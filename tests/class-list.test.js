// Who is on the class list, and that the member list says nothing about who
// joined when.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, as, signIn, member } from './db.js';

test('a college account outside the class list cannot join or use the site', async () => {
  const db = await freshDb();
  await db.exec("delete from public.divisions where id = 'A'"); // leaves 00aaa500 to 999
  await member(db, { email: '00aaa500@example.edu' });
  const other = await signIn(db, { email: '00aaa001@example.edu' });
  await assert.rejects(as(db, other, 'select public.join_class()'), /not in a division/);
  await assert.rejects(as(db, other, 'select public.college_only()'), /only for students on its class list/);
});

test('there is no name search, class total or count per division', async () => {
  const db = await freshDb();
  const { rows } = await db.query(
    `select proname from pg_proc where proname in ('find_classmate', 'final_stats', 'signup_counts')`);
  assert.deepEqual(rows, []);
});

test('the member list is kept out of joining order', async () => {
  const db = await freshDb();
  const { rows: [job] } = await db.query("select command from cron.job where jobname = 'shuffle-users'");
  for (let i = 0; i < 6; i++) await member(db);
  await db.exec(job.command);
  const { rows } = await db.query('select member_id from public.users');
  assert.deepEqual(rows, rows.toSorted((a, b) => (a.member_id < b.member_id ? -1 : 1)));
});
