// Every call to libsodium is in this file. Nothing here sends or stores
// anything: callers get bytes back and decide what to upload.
//
// The page loads libsodium with two plain <script> tags, which set
// window.sodium. Call ready() before anything else.
import WORDS from './wordlist.js';

let sodium;
export async function ready() {
  await globalThis.sodium.ready;
  sodium = globalThis.sodium;
}

// ---- Passphrase ----

export function newPassphrase() {
  // randombytes_uniform uses the browser's crypto.getRandomValues and picks
  // every word with equal chance. A draw that signup would refuse (a repeated
  // word, about 1 in 1,300) is drawn again, so nobody is handed a bad one.
  for (;;) {
    const passphrase = Array.from({ length: 4 },
      () => WORDS[sodium.randombytes_uniform(WORDS.length)]).join('-');
    if (isStrongEnough(passphrase)) return passphrase;
  }
}

// Capitals, spaces and hyphens do not matter when typing it back.
const words = (passphrase) =>
  passphrase.normalize('NFKC').toLowerCase().split(/[\s-]+/).filter(Boolean);

export function isStrongEnough(passphrase) {
  return new Set(words(passphrase).filter((w) => w.length >= 3)).size >= 4;
}

// Whether two typings are the same passphrase, by the same rules as unlock.
export function samePassphrase(a, b) {
  return words(a).join(' ') === words(b).join(' ');
}

// ---- Locking the private key ----

// Argon2id cost. Changing this after signups open would lock everyone out.
// It may be lowered before launch for slow phones, never below INTERACTIVE.
function lockingKey(passphrase, salt) {
  try {
    return sodium.crypto_pwhash(
      sodium.crypto_secretbox_KEYBYTES, words(passphrase).join(' '), salt,
      sodium.crypto_pwhash_OPSLIMIT_MODERATE,
      sodium.crypto_pwhash_MEMLIMIT_MODERATE,
      sodium.crypto_pwhash_ALG_ARGON2ID13);
  } catch { // it needs 256 MB at once
    throw new Error('This device ran out of memory. Close other tabs and apps and try again, or use a laptop or another device. Your words are fine.');
  }
}

// Makes a key pair. Only the returned values are uploaded; the unlocked
// private key never leaves this function.
export function createKeys(passphrase) {
  if (!isStrongEnough(passphrase)) throw new Error('use at least four words');
  const pair = sodium.crypto_box_keypair();
  const kdfSalt = sodium.randombytes_buf(sodium.crypto_pwhash_SALTBYTES);
  const keyNonce = sodium.randombytes_buf(sodium.crypto_secretbox_NONCEBYTES);
  const key = lockingKey(passphrase, kdfSalt);
  const lockedPrivateKey =
    sodium.crypto_secretbox_easy(pair.privateKey, keyNonce, key);
  sodium.memzero(key);
  sodium.memzero(pair.privateKey);
  return {
    publicKey: pair.publicKey, kdfSalt, keyNonce, lockedPrivateKey,
    keyCode: keyCode(pair.publicKey),
  };
}

// Returns the private key, to be kept in memory only.
export function unlock(passphrase, { kdfSalt, keyNonce, lockedPrivateKey }) {
  const key = lockingKey(passphrase, kdfSalt);
  try {
    return sodium.crypto_secretbox_open_easy(lockedPrivateKey, keyNonce, key);
  } catch {
    throw new Error('wrong passphrase');
  } finally {
    sodium.memzero(key);
  }
}

// ---- Key codes ----

// Three words that stand for a public key, for people to compare. They are a
// convenience: programs must compare whole keys (see sealNote).
export function keyCode(publicKey) {
  const hash = sodium.crypto_generichash(32, publicKey);
  const view = new DataView(hash.buffer, hash.byteOffset);
  return [0, 4, 8]
    .map((at) => WORDS[view.getUint32(at) % WORDS.length]).join('-');
}

// ---- Notes ----

// Every note is padded to one of these. 512 and 1024 cover 600 characters of
// Latin text; 2048 is for 600 characters of Gujarati or Hindi (3 bytes each in
// UTF-8), which would not fit 1024. Longer than that fails loudly below.
const SIZES = [512, 1024, 2048];

// Seals a note so that only the recipient can open it. Refuses unless the key
// from the database equals the one frozen in keys.json.
export function sealNote({ text, signedAs }, recipientKey, frozenKey) {
  if (!frozenKey || recipientKey.length !== frozenKey.length
      || !sodium.memcmp(recipientKey, frozenKey)) {
    throw new Error("this person's key does not match the published list");
  }
  const plain = sodium.from_string(
    JSON.stringify({ v: 1, text, signedAs: signedAs || undefined }));
  const size = SIZES.find((s) => plain.length < s);
  if (!size) throw new Error('note is too long');
  return sodium.crypto_box_seal(sodium.pad(plain, size), recipientKey);
}

export function openNote(ciphertext, publicKey, privateKey) {
  const padded = sodium.crypto_box_seal_open(ciphertext, publicKey, privateKey);
  const note = JSON.parse(
    sodium.to_string(sodium.unpad(padded, padded.length)));
  if (note.v !== 1 || typeof note.text !== 'string') {
    throw new Error('unreadable note');
  }
  return { text: note.text, signedAs: String(note.signedAs ?? '') };
}

// ---- The database's text form of bytes ----

export const toBytea = (bytes) => `\\x${sodium.to_hex(bytes)}`;
export const fromBytea = (text) => sodium.from_hex(text.slice(2));

// ---- The landing page demo ----

// A key pair for trying out sealing before signing up. It is never stored or
// uploaded, and is gone when the page closes.
export function throwawayKeys() {
  return sodium.crypto_box_keypair();
}
