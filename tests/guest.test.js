// A college account that is not taking part may look at the board, and
// nothing else. A non-college account may not look at all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, setPhase, as, signIn, member } from './db.js';

test('a visitor can see published pages after board_at, but cannot report or read notes', async () => {
  const db = await freshDb();
  const asha = await member(db);
  await setPhase(db, 'board_at');
  await as(db, asha, 'select public.save_page($1, $2, true, $3)', ['a quote', null, '[]']);

  const visitor = await signIn(db, { email: '99zzz999@nirmauni.ac.in' });
  const stranger = await signIn(db, { email: 'x@example.com', custom_claims: {} });
  const board = (who) => as(db, who, 'select quote from public.board()');

  assert.deepEqual(await board(visitor), [{ quote: 'a quote' }]);
  assert.deepEqual(await board(stranger), []);
  assert.deepEqual(await as(db, visitor, 'select * from public.notes'), []);
  assert.deepEqual(await as(db, visitor, 'select display_name from public.users'), []);
  await assert.rejects(as(db, visitor, 'select public.report($1, $2)', [asha, 'q:x']), /only members/);
  await assert.rejects(as(db, visitor, 'select public.submit_feedback($1)', ['hello']));
});

test('before board_at a visitor sees nothing', async () => {
  const db = await freshDb();
  const asha = await member(db);
  await setPhase(db, 'reveal_at');
  await as(db, asha, 'select public.save_page($1, $2, true, $3)', ['a quote', null, '[]']);
  const visitor = await signIn(db, { email: '99zzz999@nirmauni.ac.in' });
  assert.deepEqual(await as(db, visitor, 'select * from public.board()'), []);
});

test('only an email shaped like a student roll number may look', async () => {
  const db = await freshDb();
  const asha = await member(db);
  await setPhase(db, 'board_at');
  await as(db, asha, 'select public.save_page($1, $2, true, $3)', ['a quote', null, '[]']);
  const staff = await signIn(db, { email: 'someone.name@nirmauni.ac.in' });
  assert.deepEqual(await as(db, staff, 'select * from public.board()'), []);
  const student = await signIn(db, { email: '99ZZZ999@nirmauni.ac.in' }); // case does not matter
  assert.equal((await as(db, student, 'select * from public.board()')).length, 1);
});

test('only members can read feedback and class totals', async () => {
  const db = await freshDb();
  const asha = await member(db);
  await setPhase(db, 'board_at');
  await as(db, asha, 'select public.submit_feedback($1)', ['lovely week']);
  const visitor = await signIn(db, { email: '99zzz999@nirmauni.ac.in' });
  const stranger = await signIn(db, { email: 'x@example.com', custom_claims: {} });

  for (const who of [visitor, stranger]) {
    await assert.rejects(as(db, who, 'select * from public.feedback_list()'), /only members/);
    await assert.rejects(as(db, who, 'select * from public.final_stats()'), /only members/);
    assert.deepEqual(await as(db, who, `select * from public.find_classmate('dummy')`), []);
  }
  assert.equal((await as(db, asha, 'select * from public.feedback_list()')).length, 1);
  assert.equal((await as(db, asha, 'select * from public.final_stats()')).length, 1);
});

test('the API checks for a student college account before every request', async () => {
  const db = await freshDb();
  const gate = (who) => as(db, who, 'select public.college_only()');
  const { rows: [role] } = await db.query(`select rolconfig from pg_roles where rolname = 'authenticator'`);
  assert.deepEqual(role.rolconfig, ['pgrst.db_pre_request=public.college_only']);

  await gate(null); // not signed in: the clock, the schedule and the public keys only
  await gate(await member(db));
  await gate(await signIn(db, { email: '99zzz999@nirmauni.ac.in' })); // a student not taking part
  for (const outsider of [
    { email: 'x@example.com', custom_claims: {} },
    { email: 'someone.name@nirmauni.ac.in' }, // staff
    { email: '99zzz999@nirmauni.ac.in', custom_claims: {} },
    { email: '99zzz999@nirmauni.ac.in', email_verified: false },
  ]) await assert.rejects(gate(await signIn(db, outsider)), /only for students/);
});

test('someone who joined but never made keys can look at the board', async () => {
  const db = await freshDb();
  const asha = await member(db);
  const keyless = await signIn(db);
  await as(db, keyless, 'select public.join_class()');
  await setPhase(db, 'board_at');
  await as(db, asha, 'select public.save_page($1, $2, true, $3)', ['a quote', null, '[]']);
  assert.deepEqual(await as(db, keyless, 'select quote from public.board()'), [{ quote: 'a quote' }]);
});
