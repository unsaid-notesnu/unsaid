// The practice site must serve the real pages and never point at Supabase.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as c from '../web/crypto/crypto.js';
import { startDevServer } from './dev-server.js';
import { PASSPHRASE } from './practice.js';

test('practice site: sign in as a dummy student', async (t) => {
  const server = await startDevServer(0);
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const get = async (path) => (await fetch(origin + path)).text();

  for (const file of ['/', '/config.js']) {
    assert.doesNotMatch(await get(file), /supabase\.co/, file);
  }
  const ids = [...(await get('/auth/v1/authorize')).matchAll(/access_token=([\w-]+)/g)]
    .map((m) => m[1]);
  const join = (id) => fetch(`${origin}/rest/v1/rpc/join_class`,
    { method: 'POST', headers: { Authorization: `Bearer ${id}` } });

  assert.equal((await join(ids[0])).status, 204);
  assert.equal((await join(ids.at(-1))).status, 400);
});

test('practice site: /dev/state reports the stage and the requests made', async (t) => {
  const server = await startDevServer(0);
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const state = async () => (await fetch(`${origin}/dev/state`)).json();

  assert.equal((await state()).current, 'signups_open');
  await fetch(`${origin}/dev?phase=reveal_at`);
  const after = await state();
  assert.equal(after.current, 'reveal_at');
  assert.equal(after.people.length, 6);
  assert.match(await (await fetch(`${origin}/dev`)).text(), /Practice site/);
});

// Signs in as a practice student, with the requests web/ makes.
async function open(server) {
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { people } = await (await fetch(`${origin}/dev/state`)).json();
  const call = (who) => async (path, body, method = body ? 'POST' : 'GET') => {
    const { id } = people.find((p) => p.name === who);
    const response = await fetch(`${origin}/rest/v1/${path}`,
      { method, body: body && JSON.stringify(body), headers: { Authorization: `Bearer ${id}` } });
    const text = await response.text();
    if (!response.ok) throw new Error(JSON.parse(text).message);
    return text ? JSON.parse(text) : null;
  };
  return { origin, call, move: (phase) => fetch(`${origin}/dev?phase=${phase}`) };
}

test('practice site: every stage has something to try, from writing to feedback', async (t) => {
  const server = await startDevServer(0);
  t.after(() => server.close());
  const { origin, call, move } = await open(server);
  const asha = call('Dummy Asha');

  assert.equal((await fetch(`${origin}/keys.json`)).status, 404, 'no keys before writing opens');
  await move('writing_opens');
  const frozen = await (await fetch(`${origin}/keys.json`)).json();
  const classmates = await asha('users?select=id,member_id,display_name,roll_number,public_key&public_key=not.is.null');
  assert.ok(classmates.length > 20);
  for (const p of classmates) assert.equal(frozen[p.member_id], p.public_key);

  const friends = classmates.filter((p) => p.display_name === 'Dummy Dev');
  const sealed = c.sealNote({ text: 'From Asha' }, c.fromBytea(friends[0].public_key), c.fromBytea(friends[0].public_key));
  const note = { recipient_id: friends[0].id, ciphertext: c.toBytea(sealed) };
  assert.equal(await asha('rpc/send_note', note), null);
  await assert.rejects(asha('rpc/send_note', note), 'one note per person');
  assert.deepEqual(await asha('sent?select=recipient_ids'), [{ recipient_ids: [friends[0].id] }]);
  await assert.rejects(asha('badges?select=user_id,badge'), 'badges are gone');

  await move('writing_closes');
  assert.deepEqual(await asha('notes?select=id,ciphertext,hidden&order=id'), [], 'still locked');

  await move('reveal_at');
  const dev = call('Dummy Dev');
  const [key] = await dev('rpc/my_key', {});
  const privateKey = c.unlock(PASSPHRASE, { kdfSalt: c.fromBytea(key.kdf_salt),
    keyNonce: c.fromBytea(key.key_nonce), lockedPrivateKey: c.fromBytea(key.locked_private_key) });
  const notes = await dev('notes?select=id,ciphertext,hidden&order=id');
  const texts = notes.map((n) => c.openNote(c.fromBytea(n.ciphertext), c.fromBytea(key.public_key), privateKey).text);
  assert.equal(texts.length, 13);
  assert.ok(texts.includes('From Asha'));
  await dev(`notes?id=eq.${notes[0].id}`, { hidden: true }, 'PATCH');
  assert.equal((await dev('notes?select=hidden')).filter((n) => n.hidden).length, 1);
  await dev('rpc/save_page', { quote: 'Mine', photo: null, published: true,
    pins: [{ note_id: notes[0].id, text: 'Pinned' }] });
  assert.equal((await dev('rpc/my_page', {}))[0].quote, 'Mine');

  await move('board_at');
  assert.ok((await dev('rpc/board', {})).some((p) => p.quote === 'Mine'), 'your own page is kept');
  const pages = await asha('rpc/board', {});
  assert.ok(pages.length >= 10);
  assert.ok((await asha('pins?select=user_id,note_id,plaintext&order=position')).length >= 5);
  await asha('rpc/report', { page: pages[0].user_id, item: pages[0].quote_item });
  assert.deepEqual(await asha('rpc/my_hidden_items', {}), []);
  assert.equal(await asha('rpc/i_sent_feedback', {}), false);
  await asha('rpc/submit_feedback', { body: 'Made-up feedback' });
  assert.equal(await asha('rpc/i_sent_feedback', {}), true);
  assert.equal((await asha('rpc/feedback_list', {})).length, 7);

  // Back to writing: a new database, so writing is really open again.
  await move('writing_opens');
  const again = (await open(server)).call('Dummy Asha');
  assert.deepEqual(await again('sent?select=recipient_ids'), []);
  assert.ok((await again('users?select=id')).length > 20);
});

test('practice site: it knows every database function the site calls', async (t) => {
  const server = await startDevServer(0);
  t.after(() => server.close());
  const { call } = await open(server);
  const web = new URL('../web/', import.meta.url);
  const source = readdirSync(web).filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(new URL(f, web), 'utf8')).join('\n');
  const names = new Set([...source.matchAll(/rest\/v1\/rpc\/(\w+)/g)].map((m) => m[1]));
  assert.ok(names.size > 10);
  names.delete('leave'); // deletes the caller, who would then be refused everything: asked last
  for (const name of [...names, 'leave']) {
    // Called with nothing, most are refused. Only "no such function" is a failure.
    await call('Dummy Bilal')(`rpc/${name}`, {}).catch((error) =>
      assert.doesNotMatch(error.message, /There is no function called/, name));
  }
  await assert.rejects(call('Outside every division')('rpc/board', {}), /only for students on its class list/);
  await assert.rejects(call('Dummy Asha')('rpc/not_there', {}), /There is no function called/);
  await assert.rejects(call('Dummy Asha')('users;drop?select=id'), /does not understand/);
});

test('the practice site stays on this computer unless asked to open to a phone', async () => {
  for (const [options, address] of [[{}, '127.0.0.1'], [{ phone: true }, '0.0.0.0']]) {
    const server = await startDevServer(0, options);
    assert.equal(server.address().address, address);
    server.close();
  }
});
