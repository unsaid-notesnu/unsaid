// Rule 3: signup uploads the public key and the locked private key, nothing else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as c from '../web/crypto/crypto.js';
import { saveKeys, testPassphrase } from '../web/signup.js';

globalThis.sodium = createRequire(import.meta.url)('libsodium-wrappers-sumo');

test('signup uploads no passphrase and no unlocked key', async (t) => {
  await c.ready();
  // Fixed words with letters hex never has, so none can turn up by chance in the
  // upload's hex or field names (random words sometimes did).
  const passphrase = 'zigzag-window-mitten-violin';
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    sent.push([url, options.body]);
    return new Response(null, { status: 204 });
  });
  const { keyCode } = await saveKeys('token', passphrase);

  assert.equal(sent.length, 1);
  const [url, text] = sent[0];
  assert.ok(url.endsWith('/rest/v1/rpc/set_keys'));
  const body = JSON.parse(text);
  assert.deepEqual(Object.keys(body).sort(),
    ['kdf_salt', 'key_code', 'key_nonce', 'locked_private_key', 'public_key']);
  assert.equal(body.key_code, keyCode);
  for (const word of passphrase.split('-').filter((w) => !keyCode.includes(w))) {
    assert.ok(!text.includes(word), word);
  }
  // The 32-byte private key is only in the upload inside its 48-byte lock.
  const unlocked = c.unlock(passphrase, {
    kdfSalt: c.fromBytea(body.kdf_salt),
    keyNonce: c.fromBytea(body.key_nonce),
    lockedPrivateKey: c.fromBytea(body.locked_private_key),
  });
  assert.ok(!text.includes(c.toBytea(unlocked).slice(2)));
});

test('testing the passphrase sends nothing and only the right words pass', async (t) => {
  await c.ready();
  const keys = c.createKeys('zigzag-window-mitten-violin');
  const stored = {
    kdf_salt: c.toBytea(keys.kdfSalt),
    key_nonce: c.toBytea(keys.keyNonce),
    locked_private_key: c.toBytea(keys.lockedPrivateKey),
  };
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null));
  testPassphrase('Zigzag window  MITTEN violin', stored);
  assert.throws(() => testPassphrase('zigzag-window-mitten-cello', stored), /wrong passphrase/);
  assert.equal(fetch.mock.callCount(), 0);
});

// A weak phone can run out of memory while locking the key. Nothing may be
// saved then, so the person can still sign up on another device.
test('a device that runs out of memory saves no key and says where to go', async (t) => {
  await c.ready();
  t.mock.method(globalThis.sodium, 'crypto_pwhash', () => { throw new Error('out of memory'); });
  const calls = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }));
  await assert.rejects(saveKeys('token', 'zigzag-window-mitten-violin'), /laptop or another device/);
  assert.equal(calls.mock.callCount(), 0);
});
