// What the writing, inbox, page and key screens send and receive.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as c from '../web/crypto/crypto.js';
import { sendNote } from '../web/write.js';
import { openAll } from '../web/inbox.js';
import { savePage, photoSize, withSignature } from '../web/page.js';
import { stage } from '../web/member.js';
import { writeKeys } from '../tools/keys.js';

globalThis.sodium = createRequire(import.meta.url)('libsodium-wrappers-sumo');
before(() => c.ready());

function capture(t, reply = () => new Response(null, { status: 204 })) {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    sent.push([url, options.body]);
    return reply();
  });
  return sent;
}

test('a sent note leaves the browser sealed, with no sender', async (t) => {
  const sent = capture(t);
  const pair = c.throwawayKeys();
  const to = { id: 'their-id', member_id: 'm', public_key: c.toBytea(pair.publicKey) };
  await sendNote('token', to, { text: 'a made-up secret' }, { m: to.public_key });

  const body = JSON.parse(sent[0][1]);
  assert.deepEqual(Object.keys(body).sort(), ['ciphertext', 'recipient_id']);
  assert.ok(!sent[0][1].includes('secret'));
  const notes = openAll([{ ciphertext: body.ciphertext }], pair.publicKey, pair.privateKey);
  assert.deepEqual(notes.map((n) => n.text), ['a made-up secret']);

  const other = c.toBytea(c.throwawayKeys().publicKey);
  await assert.rejects(sendNote('token', to, { text: 'x' }, { m: other }), /does not match/);
  await assert.rejects(sendNote('token', to, { text: 'x' }, {}), /does not match/);
  assert.equal(sent.length, 1);
});

test('saving a page uploads the chosen notes and no others', async (t) => {
  const sent = capture(t);
  await savePage('token', { quote: ' hi ', photo: null, published: true },
    [{ id: 'n1', text: 'chosen', signedAs: '' }]);
  assert.deepEqual(JSON.parse(sent[0][1]),
    { quote: 'hi', photo: null, published: true, pins: [{ note_id: 'n1', text: 'chosen' }] });
});

test('signatures are labelled as unchecked, in downloads and in pins', async (t) => {
  assert.equal(withSignature({ text: 'hi', signedAs: 'Anyone' }), 'hi\n(signed as Anyone, not checked)');
  const sent = capture(t);
  await savePage('token', { quote: '', photo: null, published: false },
    [{ id: 'n1', text: 'hi', signedAs: 'Anyone' }]);
  assert.equal(JSON.parse(sent[0][1]).pins[0].text, 'hi\n(signed as Anyone, not checked)');
});

test('photos are shrunk to at most 400 pixels on the longer side', () => {
  assert.deepEqual(photoSize(4000, 3000), { width: 400, height: 300 });
  assert.deepEqual(photoSize(1080, 1920), { width: 225, height: 400 });
  assert.deepEqual(photoSize(300, 200), { width: 300, height: 200 }); // never enlarged
});

test('the key list is written once and never replaced', async (t) => {
  const path = join(mkdtempSync(join(tmpdir(), 'keys-')), 'keys.json');
  let rows = [];
  capture(t, () => Response.json(rows));
  await writeKeys(path);
  assert.ok(!existsSync(path));
  rows = [{ member_id: 'm', public_key: '\\x01' }];
  await writeKeys(path);
  rows = [{ member_id: 'm', public_key: '\\x02' }];
  await writeKeys(path);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), { m: '\\x01' });
});

test('each stage of the schedule has its own screen', () => {
  const settings = {
    writing_opens: '2026-01-02', writing_closes: '2026-01-03', reveal_at: '2026-01-04',
    board_at: '2026-01-05', shutdown_at: '2026-01-06',
  };
  const names = [1, 2, 3, 4, 5, 6].map((d) => stage(settings, Date.parse(`2026-01-0${d}`)));
  assert.deepEqual(names, ['signup', 'writing', 'waiting', 'reveal', 'board', 'over']);
});
