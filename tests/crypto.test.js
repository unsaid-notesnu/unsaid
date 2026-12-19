// Rules 1 and 3: only the recipient's passphrase opens a note.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as c from '../web/crypto/crypto.js';
import WORDS from '../web/crypto/wordlist.js';

const require = createRequire(import.meta.url);
globalThis.sodium = require('libsodium-wrappers-sumo');

let passphrase, keys, privateKey;
before(async () => {
  await c.ready();
  passphrase = c.newPassphrase();
  keys = c.createKeys(passphrase);
  privateKey = c.unlock(passphrase, keys);
});

const seal = (note) => c.sealNote(note, keys.publicKey, keys.publicKey);
const open = (sealed) => c.openNote(sealed, keys.publicKey, privateKey);

test('a passphrase is four words from the full list', () => {
  assert.equal(WORDS.length, 7776);
  assert.equal(new Set(WORDS).size, 7776);
  assert.ok(c.isStrongEnough(passphrase));
  for (const weak of ['', 'one two three', 'same same same same', 'a b c d']) {
    assert.equal(c.isStrongEnough(weak), false, weak);
  }
});

test('every word is plain letters, so the passphrase splitter keeps it whole', () => {
  for (const word of WORDS) assert.match(word, /^[a-z]{3,}$/, word);
  assert.equal(new Set(WORDS).size, WORDS.length);
  assert.ok(c.isStrongEnough('dropdown felttip tshirt yoyos'));
});

test('what gets uploaded holds no unlocked private key', () => {
  assert.deepEqual(Object.keys(keys).sort(),
    ['kdfSalt', 'keyCode', 'keyNonce', 'lockedPrivateKey', 'publicKey']);
  assert.equal(keys.lockedPrivateKey.length, 48);
  assert.ok(!Buffer.from(keys.lockedPrivateKey).includes(Buffer.from(privateKey)));
});

test('typing style does not matter, a wrong passphrase does', () => {
  const retyped = passphrase.toUpperCase().replaceAll('-', '  ');
  assert.deepEqual(c.unlock(retyped, keys), privateKey);
  assert.throws(() => c.unlock('wrong words entirely here', keys), /wrong passphrase/);
});

test('notes survive the round trip at one of three fixed sizes', () => {
  for (const [length, size] of [[1, 560], [400, 560], [600, 1072], [1500, 2096]]) {
    const note = { text: 'x'.repeat(length), signedAs: 'A friend' };
    const sealed = seal(note);
    assert.equal(sealed.length, size);
    assert.deepEqual(open(sealed), note);
  }
  assert.deepEqual(open(seal({ text: 'नमस्ते 👋' })), { text: 'नमस्ते 👋', signedAs: '' });
  // Worst case for 600 characters: 3 bytes each in UTF-8, still must seal.
  const gujarati = { text: 'ન'.repeat(600), signedAs: 'A friend' };
  assert.deepEqual(open(seal(gujarati)), gujarati);
  assert.throws(() => seal({ text: 'x'.repeat(3000) }), /too long/);
});

test('a tampered note does not open', () => {
  const sealed = seal({ text: 'hello' });
  sealed[100] ^= 1;
  assert.throws(() => open(sealed));
});

test('a swapped key is refused before sealing', () => {
  const other = c.createKeys('four invented test words').publicKey;
  for (const frozen of [keys.publicKey, undefined]) {
    assert.throws(() => c.sealNote({ text: 'hi' }, other, frozen), /does not match/);
  }
});

test('key codes are three listed words; bytes convert both ways', () => {
  assert.equal(c.keyCode(keys.publicKey), keys.keyCode);
  const listed = WORDS.filter((w) => keys.keyCode.includes(w));
  assert.ok(listed.length >= 3);
  assert.deepEqual(c.fromBytea(c.toBytea(keys.publicKey)), keys.publicKey);
  assert.match(c.toBytea(keys.publicKey), /^\\x[0-9a-f]{64}$/);
});

test('a generated passphrase is never one that signup would refuse', () => {
  // About 1 in 1,300 random draws repeat a word; those are drawn again.
  for (let i = 0; i < 20000; i++) assert.ok(c.isStrongEnough(c.newPassphrase()));
});
