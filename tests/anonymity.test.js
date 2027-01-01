// Rules 2, 5 and 7: nothing links a note to the person who sent it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, setPhase, as, member, send, bytes } from './db.js';

async function classroom(size) {
  const db = await freshDb();
  const people = [];
  for (let i = 0; i < size; i++) people.push(await member(db));
  await setPhase(db, 'writing_opens');
  return { db, people };
}

const rows = async (db, sql) => (await db.query(sql)).rows;
const stamps = async (db, table) =>
  (await rows(db, `select distinct xmin::text as x from public.${table}`)).map((r) => r.x);

test('no table that holds a note has a sender, date or time column', async () => {
  const db = await freshDb();
  const columns = await rows(db, `select table_name || '.' || column_name as c
    from information_schema.columns
    where table_name in ('notes', 'note_queue') order by 1`);
  assert.deepEqual(columns.map((r) => r.c), [
    'note_queue.ciphertext', 'note_queue.id', 'note_queue.recipient_id',
    'notes.ciphertext', 'notes.hidden', 'notes.id', 'notes.recipient_id',
  ]);
});

test('database row stamps do not link notes to senders', async () => {
  const { db, people } = await classroom(14);
  const [target, ...writers] = people;
  for (const writer of writers) {
    await send(db, writer, target);
    // Every waiting note carries the same stamp.
    assert.equal((await stamps(db, 'note_queue')).length, 1);
  }

  await db.query('select public.flush_queue()');
  assert.equal((await rows(db, 'select 1 from public.note_queue')).length, 10);
  assert.equal((await rows(db, 'select 1 from public.notes')).length, 3);
  const linked = await rows(db, `select 1 from public.notes n
    join public.sent s on s.xmin::text = n.xmin::text`);
  assert.equal(linked.length, 0);

  await setPhase(db, 'writing_closes');
  await db.query('select public.close_writing()');
  assert.equal((await rows(db, 'select 1 from public.notes')).length, 13);
  assert.equal((await rows(db, 'select 1 from public.note_queue')).length, 0);
  assert.equal((await rows(db, 'select 1 from public.sent')).length, 0);
  const noteStamps = await stamps(db, 'notes');
  assert.equal(noteStamps.length, 1);
  assert.equal((await rows(db, 'select 1 from public.write_counts')).length, 0);
});

test('close_writing does nothing early, and only runs once', async () => {
  const { db, people: [a, b] } = await classroom(2);
  await send(db, a, b);
  await db.query('select public.close_writing()');
  assert.equal((await rows(db, 'select 1 from public.sent')).length, 1);

  await setPhase(db, 'writing_closes');
  await db.query('select public.close_writing()');
  const before = await stamps(db, 'notes');
  await db.query('select public.close_writing()');
  assert.deepEqual(await stamps(db, 'notes'), before);
});

test('one note per pair, only while writing is open', async () => {
  const { db, people: [a, b] } = await classroom(2);
  await send(db, a, b);
  await assert.rejects(send(db, a, b), /already written/);
  await assert.rejects(send(db, a, a), /cannot write/);
  await assert.rejects(
    as(db, b, 'select public.send_note($1, $2)', [a, bytes(100)]), /check constraint/);
  await setPhase(db, 'writing_closes');
  await assert.rejects(send(db, b, a), /closed/);
});

test('members cannot touch notes or the queue directly', async () => {
  const { db, people: [a, b] } = await classroom(2);
  await send(db, a, b);
  for (const sql of [
    'select * from public.note_queue',
    'select * from public.write_counts',
    'insert into public.notes (id) values (gen_random_uuid())',
    'delete from public.notes',
    'delete from public.sent',
    'select public.flush_queue(0)',
    'select public.close_writing()',
    'select public.shut_down()',
  ]) {
    await assert.rejects(as(db, a, sql), /permission denied/, sql);
  }
  const [mine] = await as(db, a, 'select recipient_ids from public.sent');
  assert.deepEqual(mine.recipient_ids, [b]);
  assert.deepEqual(await as(db, b, 'select * from public.sent'), []);
});

// Why the queue exists, and the limit of what it hides: the latest sender's
// row shares its stamp with every waiting note, so it points at the whole
// queue and at no single note in it.
test('the latest send matches the whole queue, not one note', async () => {
  const { db, people: [a, b, c] } = await classroom(3);
  await send(db, a, c);
  await send(db, b, c);
  const matches = await rows(db, `select s.sender_id from public.note_queue q
    join public.sent s on s.xmin::text = q.xmin::text`);
  assert.deepEqual(matches.map((r) => r.sender_id), [b, b]);
});

test('the queue keeps 10 notes back, across all divisions', async () => {
  const db = await freshDb();
  const divisions = [];
  for (const first of [1, 500]) {
    const people = [];
    for (let i = 0; i < 13; i++) {
      people.push(await member(db, {
        email: `00aaa${String(first + i).padStart(3, '0')}@example.edu`,
      }));
    }
    divisions.push(people);
  }
  await setPhase(db, 'writing_opens');
  for (const [target, ...writers] of divisions) {
    for (const writer of writers) await send(db, writer, target);
  }
  await send(db, divisions[0][1], divisions[1][0]); // across divisions
  await db.query('select public.flush_queue()');
  const [{ n }] = await rows(db, 'select count(*)::int as n from public.note_queue');
  assert.equal(n, 10);
});

test('the queue is flushed every 10 seconds', async () => {
  const db = await freshDb();
  assert.deepEqual(await rows(db, `select schedule, command from cron.job
    where jobname = 'flush-queue'`),
  [{ schedule: '10 seconds', command: 'select public.flush_queue()' }]);
  // Called with no argument, as the job does, so it keeps the default 10.
  const [{ keep }] = await rows(db, `select pg_get_function_arguments(oid) as keep
    from pg_proc where proname = 'flush_queue'`);
  assert.equal(keep, 'keep integer DEFAULT 10');
});
