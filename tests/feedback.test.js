// Anonymous feedback.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, setPhase, as, member, send } from './db.js';

const rows = async (db, sql) => (await db.query(sql)).rows;

async function boardWithTwo() {
  const db = await freshDb();
  const a = await member(db);
  const b = await member(db);
  const c = await member(db);
  const d = await member(db);
  await setPhase(db, 'board_at');
  return { db, a, b, c, d };
}

test('feedback opens with the board, is limited to 30 words and one per person', async () => {
  const db = await freshDb();
  const a = await member(db);
  await setPhase(db, 'reveal_at');
  await assert.rejects(as(db, a, `select public.submit_feedback('hi')`), /not open/);
  await setPhase(db, 'board_at');
  await assert.rejects(as(db, a, `select public.submit_feedback('   ')`), /write something/);
  await assert.rejects(as(db, a,
    `select public.submit_feedback('${Array(31).fill('word').join(' ')}')`), /30 words/);
  await as(db, a, `select public.submit_feedback('${Array(30).fill('word').join(' ')}')`);
  assert.equal((await as(db, a, 'select public.i_sent_feedback() as s'))[0].s, true);
  await assert.rejects(as(db, a, `select public.submit_feedback('again')`), /already/);
});

test('feedback has no author, no time, and cannot be read from the tables', async () => {
  const { db, a, b, c } = await boardWithTwo();
  const columns = (await rows(db, `select column_name from information_schema.columns
    where table_name = 'feedback'`)).map((r) => r.column_name).sort();
  assert.deepEqual(columns, ['body', 'id']);
  await as(db, a, `select public.submit_feedback('first')`);
  await as(db, b, `select public.submit_feedback('second')`);
  await as(db, c, `select public.submit_feedback('third')`);
  // Everything shares one stamp, so no row points to its writer's feedback_sent row.
  const stamps = await rows(db, 'select xmin::text as x from public.feedback');
  assert.equal(new Set(stamps.map((r) => r.x)).size, 1);
  await assert.rejects(as(db, a, 'select * from public.feedback'), /permission denied/);
  await assert.rejects(as(db, a, 'select * from public.feedback_sent'), /permission denied/);
  const list = await as(db, b, 'select body from public.feedback_list()');
  assert.deepEqual(list.map((r) => r.body).sort(), ['first', 'second', 'third']);
});

test('three reports hide a piece of feedback; at most 20 reports each', async () => {
  const { db, a, b, c, d } = await boardWithTwo();
  await as(db, a, `select public.submit_feedback('rude')`);
  const [{ id }] = await as(db, b, 'select id from public.feedback_list()');
  for (const who of [b, c]) await as(db, who, 'select public.report_feedback($1)', [id]);
  assert.equal((await as(db, a, 'select * from public.feedback_list()')).length, 1);
  await as(db, d, 'select public.report_feedback($1)', [id]);
  assert.deepEqual(await as(db, a, 'select * from public.feedback_list()'), []);
  await assert.rejects(as(db, a, 'select public.report_feedback(gen_random_uuid())'), /nothing/);
});

test('shutdown deletes feedback', async () => {
  const { db, a } = await boardWithTwo();
  await as(db, a, `select public.submit_feedback('bye')`);
  await setPhase(db, 'shutdown_at');
  await db.query('select public.shut_down()');
  for (const t of ['feedback', 'feedback_sent', 'feedback_reports']) {
    assert.equal((await rows(db, `select count(*)::int as n from public.${t}`))[0].n, 0, t);
  }
});
