// Send cost, direct writes, report limits, server time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, setPhase, as, member, send } from './db.js';

const rows = async (db, sql) => (await db.query(sql)).rows;

async function twoDivisions(size = 5) {
  const db = await freshDb();
  const mk = async (first) => {
    const out = [];
    for (let i = 0; i < size; i++) out.push(await member(db, {
      email: `00aaa${String(first + i).padStart(3, '0')}@nirmauni.ac.in` }));
    return out;
  };
  const a = await mk(1);
  const b = await mk(500);
  await setPhase(db, 'writing_opens');
  return { db, a, b };
}

test('a send rewrites the whole queue, across divisions', async () => {
  const { db, a, b } = await twoDivisions();
  await send(db, b[1], b[0]);
  await send(db, a[1], b[0]); // a note to another division is allowed
  await send(db, a[2], a[0]);
  const stamps = await rows(db, 'select q.xmin::text as x from public.note_queue q');
  assert.equal(stamps.length, 3);
  assert.equal(new Set(stamps.map((r) => r.x)).size, 1, 'one stamp for the whole queue');
});

test('direct writes to pages and pins are refused; save_page works', async () => {
  const db = await freshDb();
  const a = await member(db);
  await setPhase(db, 'reveal_at');
  for (const sql of [
    'insert into public.pages (user_id) values (auth.uid())',
    `update public.pages set quote = 'x'`,
    'delete from public.pages',
    `insert into public.pins values (auth.uid(), 1, gen_random_uuid(), 'x')`,
    `update public.pins set plaintext = 'x'`,
    'delete from public.pins',
  ]) await assert.rejects(as(db, a, sql), /permission denied/, sql);
  await as(db, a, 'select public.save_page($1, $2, true, $3)', ['q', null, '[]']);
  assert.equal((await as(db, a, 'select * from public.my_page()')).length, 1);
  const cols = await rows(db, `select column_name from information_schema.columns
    where table_name = 'pages'`);
  assert.ok(!cols.some((c) => ['photo_path', 'avatar'].includes(c.column_name)));
});

test('there is no class_total function', async () => {
  const db = await freshDb();
  assert.deepEqual(await rows(db,
    `select 1 from pg_proc where proname = 'class_total'`), []);
});

test('a member can file at most 20 reports; reports count class-wide, but only for visible pages', async () => {
  const db = await freshDb();
  const owner = await member(db);
  const reporter = await member(db);
  const other = await member(db, { email: '00aaa600@nirmauni.ac.in' });
  await setPhase(db, 'board_at');
  const quote = 'a quote';
  await as(db, owner, 'select public.save_page($1, $2, true, $3)', [quote, null, '[]']);
  const [{ quote_item }] = await as(db, reporter, 'select quote_item from public.board()');
  await as(db, reporter, 'select public.report($1, $2)', [owner, quote_item]);
  for (let i = 1; i < 20; i++) {
    await db.query(`insert into public.reports select $1, $2, $3`,
      [reporter, owner, `filler${i}`]);
  }
  await assert.rejects(as(db, reporter, 'select public.report($1, $2)', [owner, quote_item]),
    /report limit reached/);

  await db.query('delete from public.reports');
  for (const id of [reporter, owner, other]) {
    await db.query(`insert into public.reports select $1, $2, $3`, [id, owner, quote_item]);
  }
  const [{ r: seen }] = await as(db, reporter, 'select public.is_reported($1, $2) as r',
    [owner, quote_item]);
  const [{ r: outside }] = await as(db, other, 'select public.is_reported($1, $2) as r',
    [owner, quote_item]);
  assert.equal(seen, true);
  assert.equal(outside, true); // the board is class-wide
  const stranger = '00000000-0000-4000-8000-000000000000';
  const [{ r: none }] = await as(db, stranger, 'select public.is_reported($1, $2) as r',
    [owner, quote_item]);
  assert.equal(none, false);
});

test('server_now works for anonymous callers', async () => {
  const db = await freshDb();
  const [{ t }] = await as(db, null, 'select public.server_now() as t');
  assert.ok(Math.abs(new Date(t) - Date.now()) < 60000);
});

test('shutdown survives a missing audit log table, and clears it when present', async () => {
  const db = await freshDb();
  await db.exec('create table auth.audit_log_entries (id int)');
  await db.exec('insert into auth.audit_log_entries values (1)');
  await member(db);
  await setPhase(db, 'shutdown_at');
  await db.query('select public.shut_down()');
  assert.equal((await rows(db, 'select 1 from auth.audit_log_entries')).length, 0);
});
