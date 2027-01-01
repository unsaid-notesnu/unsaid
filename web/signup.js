// Choosing a passphrase and making keys. The passphrase stays on this page:
// only what saveKeys lists is uploaded.
import * as crypto from './crypto/crypto.js';
import { request } from './api.js';
import { rememberKey } from './remember.js';
import { peek } from './peek.js';
import { h } from './dom.js';
import { when } from './when.js';

const el = (id) => document.getElementById(id);
const STEPS = ['choose', 'confirm', 'done'];
// 'joined' is the finished screen: no step bar, nothing left to tick.
const step = (name) => {
  [...STEPS, 'joined'].forEach((s) => { el(`step-${s}`).hidden = s !== name; });
  el('steps').hidden = name === 'joined';
  const at = STEPS.indexOf(name);
  el('steps').querySelectorAll('li').forEach((li, i) => {
    li.className = i < at ? 'past' : '';
    if (i === at) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
  });
};

export async function saveKeys(token, passphrase) {
  const keys = crypto.createKeys(passphrase);
  await request(token, 'rest/v1/rpc/set_keys', {
    public_key: crypto.toBytea(keys.publicKey),
    kdf_salt: crypto.toBytea(keys.kdfSalt),
    key_nonce: crypto.toBytea(keys.keyNonce),
    locked_private_key: crypto.toBytea(keys.lockedPrivateKey),
    key_code: keys.keyCode,
  });
  return { keyCode: keys.keyCode, publicKey: crypto.toBytea(keys.publicKey) };
}

// Whether these words open the locked key the database holds, so a forgotten
// passphrase is found while a new one can still be made. Nothing is sent, and
// the opened private key is wiped at once.
export function testPassphrase(passphrase, key) {
  crypto.unlock(passphrase, {
    kdfSalt: crypto.fromBytea(key.kdf_salt),
    keyNonce: crypto.fromBytea(key.key_nonce),
    lockedPrivateKey: crypto.fromBytea(key.locked_private_key),
  }).fill(0);
}

// key is from my_key(); member.js has already checked it against this
// device. myId is the sign-in (auth) ID.
export async function showSignup(token, key, myId) {
  await crypto.ready();
  let passphrase = '';
  peek(el('retype'));
  peek(el('test-passphrase'));
  let locked = key; // what the database holds, for the passphrase test

  const joined = (keyCode) => {
    el('test-passphrase').value = el('test-result').textContent = '';
    el('joined-key-code').textContent = keyCode;
    step('joined');
  };
  const done = (keyCode) => {
    el('key-code').textContent = keyCode;
    // Continue stays off until the code is written down.
    el('written-down').checked = false;
    el('finish').disabled = true;
    step('done');
  };
  el('written-down').onchange = () => { el('finish').disabled = !el('written-down').checked; };
  el('finish').onclick = () => {
    if (el('written-down').checked) joined(el('key-code').textContent);
  };
  const choose = () => {
    el('passphrase').value = crypto.newPassphrase();
    el('choose-error').textContent = '';
    step('choose');
  };

  el('another').onclick = choose;
  el('redo').onclick = choose;
  el('copy').onclick = async () => {
    await navigator.clipboard.writeText(el('passphrase').value);
    el('copy').textContent = 'Copied';
  };
  el('passphrase').oninput = el('another').onfocus = () => {
    el('copy').textContent = 'Copy';
  };
  el('next').onclick = () => {
    passphrase = el('passphrase').value;
    if (!crypto.isStrongEnough(passphrase)) {
      el('choose-error').textContent =
        'Use at least four different words, each three letters or longer.';
      return;
    }
    el('retype').value = '';
    el('confirm-error').textContent = '';
    step('confirm');
    el('retype').focus();
  };
  el('back').onclick = () => step('choose');
  el('passphrase').onkeydown = (event) => { if (event.key === 'Enter') el('next').click(); };
  el('retype').onkeydown = (event) => { if (event.key === 'Enter') el('create').click(); };
  el('create').onclick = async () => {
    if (!crypto.samePassphrase(el('retype').value, passphrase)) {
      el('confirm-error').textContent =
        'That does not match. Check your saved copy, or go back to see it.';
      return;
    }
    el('create').disabled = el('back').disabled = true;
    el('confirm-error').textContent = 'Making your keys on this device. This takes a few seconds. If the page closes or reloads, use a laptop or another device.';
    // Let that message appear: making the keys freezes the page.
    await new Promise((resolve) => setTimeout(resolve, 50));
    try {
      const { keyCode, publicKey } = await saveKeys(token, passphrase);
      // The member ID comes from the database; the device keeps it so a later
      // remap of it is noticed.
      const [mine] = await request(token, 'rest/v1/rpc/my_key', {});
      rememberKey(myId, publicKey, mine.member_id);
      locked = mine;
      el('key-warning').hidden = true;
      passphrase = el('passphrase').value = el('retype').value = '';
      done(keyCode);
    } catch (error) {
      el('confirm-error').textContent = /keys are frozen/.test(error.message)
        ? `Signups closed on ${when(1)}, before your keys were saved, so you cannot take part this round.`
        : `Your keys were not saved: ${error.message}`;
    }
    el('create').disabled = el('back').disabled = false;
  };

  el('test-passphrase').onkeydown = (event) => { if (event.key === 'Enter') el('test').click(); };
  el('test').onclick = async () => {
    el('test').disabled = el('redo').disabled = true;
    el('test-result').textContent = 'Checking on this device. This takes a few seconds.';
    await new Promise((resolve) => setTimeout(resolve, 50)); // let that show
    try {
      testPassphrase(el('test-passphrase').value, locked);
      el('test-passphrase').value = '';
      el('test-result').replaceChildren(
        h('span', { className: 'ok', textContent: 'Those words work. Keep them safe.' }));
    } catch (error) {
      el('test-result').textContent = error.message === 'wrong passphrase'
        ? 'Those words do not open your key. Try again, or make a new passphrase.'
        : error.message;
    }
    el('test').disabled = el('redo').disabled = false;
    el('test-result').scrollIntoView?.({ block: 'nearest' }); // below the fold on a small phone
  };

  if (key?.public_key) {
    // Worked out here, not taken from the database.
    joined(crypto.keyCode(crypto.fromBytea(key.public_key)));
  } else choose();
}
