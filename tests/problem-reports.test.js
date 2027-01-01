// Opt-in problem reports, anonymous and unreadable by students.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb, setPhase, as, member, signIn } from './db.js';
import { sendProblem, MAX_LENGTH } from '../web/report.js';

const report = (db, who, text = 'The deck froze') =>
  as(db, who, 'select public.report_problem($1, $2, $3)', [text, 'Write', '2026-12-19']);
const rows = async (db, sql) => (await db.query(sql)).rows;

test('a member can report; students can never read or write the tables', async () => {
  const db = await freshDb();
  const a = await member(db);
  await report(db, a);
  assert.equal((await rows(db, 'select * from public.problem_reports')).length, 1);
  for (const table of ['problem_reports', 'problem_sent']) {
    await assert.rejects(as(db, a, `select * from public.${table}`), /permission denied/);
    await assert.rejects(as(db, a, `delete from public.${table} where true`), /permission denied/);
  }
});

test('reports hold no author and no time; rows are rewritten together', async () => {
  const db = await freshDb();
  const columns = (await rows(db, `select column_name from information_schema.columns
    where table_name = 'problem_reports'`)).map((c) => c.column_name).sort();
  assert.deepEqual(columns, ['body', 'build', 'id', 'route']);
  const a = await member(db);
  const b = await member(db);
  await report(db, a, 'one');
  await report(db, b, 'two');
  const [{ n }] = await rows(db, 'select count(distinct xmin::text)::int as n from public.problem_reports');
  assert.equal(n, 1);
});

test('limits: 5 per member, 300 characters, members only, closed after shutdown', async () => {
  const db = await freshDb();
  const a = await member(db);
  for (let i = 0; i < 5; i++) await report(db, a, `try ${i}`);
  await assert.rejects(report(db, a), /report limit reached/);
  const b = await member(db);
  await assert.rejects(report(db, b, 'x'.repeat(301)), /1 to 300/);
  await assert.rejects(report(db, b, '   '), /1 to 300/);
  await assert.rejects(report(db, null), /permission denied/);
  const visitor = await signIn(db); // signed in, never joined
  await assert.rejects(report(db, visitor), /not open/);
});

test('shutdown deletes problem reports', async () => {
  const db = await freshDb();
  const a = await member(db);
  await report(db, a);
  await setPhase(db, 'shutdown_at');
  await db.exec('select public.shut_down()');
  assert.equal((await rows(db, 'select count(*)::int as n from public.problem_reports'))[0].n, 0);
  assert.equal((await rows(db, 'select count(*)::int as n from public.problem_sent'))[0].n, 0);
});

test('the site sends a report only from the button, with text, screen and build', async (t) => {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response('null', { status: 200 });
  };
  t.after(() => delete globalThis.fetch);
  await sendProblem('token', `  ${'y'.repeat(400)}  `, 'Write');
  assert.equal(calls.length, 1);
  assert.deepEqual(Object.keys(calls[0].body).sort(), ['body', 'build', 'route']);
  assert.equal(calls[0].body.body.length, MAX_LENGTH);
  // Nothing in the front end calls it by itself: only report.js's button does.
  const users = ['app.js', 'member.js', 'nav.js', 'api.js'].filter((f) =>
    readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8').includes('sendProblem'));
  assert.deepEqual(users, []);
});
