// Rules 3, 4, 6 and who can join.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb, setPhase, as, signIn, member, send } from './db.js';
import { configSql } from '../supabase/config-sql.js';
import { EMAIL_DOMAIN } from '../web/config.js';

test('only a verified college account in a division can join', async () => {
  const db = await freshDb();
  for (const claims of [
    { email_verified: false },
    { custom_claims: {} },
    { email: 'someone@example.com' },
    { email: '99zzz999@example.edu' },
  ]) {
    const id = await signIn(db, claims);
    await assert.rejects(as(db, id, 'select public.join_class()'), undefined,
      JSON.stringify(claims));
  }
});

// Roll numbers are read from config/ when the test runs, never written here.
test('the first and last roll number of each shipped division can join', async () => {
  const db = await freshDb();
  await db.exec('delete from public.divisions');
  await db.exec(configSql());
  await db.exec(configSql()); // running it again must be harmless
  await setPhase(db, 'signups_open'); // whatever dates config.js has
  const { divisions } = JSON.parse(
    readFileSync(new URL('../config/divisions.json', import.meta.url)));
  for (const { id: division, rollFrom, rollTo } of divisions) {
    for (const roll of [rollFrom, rollTo]) {
      const id = await signIn(db, { email: `${roll}@${EMAIL_DOMAIN}`, custom_claims: { hd: EMAIL_DOMAIN } });
      await as(db, id, 'select public.join_class()');
      const { rows } = await db.query(
        'select division from public.users where id = $1', [id]);
      assert.equal(rows[0].division, division);
    }
  }
  const outsider = await signIn(db, { email: `99zzz999@${EMAIL_DOMAIN}`, custom_claims: { hd: EMAIL_DOMAIN } });
  await assert.rejects(as(db, outsider, 'select public.join_class()'), /not in a division|cannot join/);
});

test('classmates cannot read email or locked keys; roll number is shared within a division', async () => {
  const db = await freshDb();
  const a = await member(db);
  await member(db);
  const rows = await as(db, a, 'select roll_number from public.users order by roll_number');
  assert.equal(rows.length, 2); // the writing screen lists classmates by roll number
  const other = await member(db, { email: '00aaa500@example.edu' });
  assert.deepEqual(await as(db, other, 'select roll_number from public.users'),
    [{ roll_number: '00aaa500' }], 'another division sees only its own');
  for (const column of ['email', 'locked_private_key', 'kdf_salt']) {
    await assert.rejects(as(db, a, `select ${column} from public.users`),
      /permission denied/, column);
  }
  await assert.rejects(as(db, null, 'select id from public.users'), /permission denied/);
});

test('keys freeze when writing opens', async () => {
  const db = await freshDb();
  const a = await member(db);
  assert.deepEqual(await as(db, null, 'select * from public.public_keys()'), []);
  await setPhase(db, 'writing_opens');
  await assert.rejects(as(db, a,
    `select public.set_keys('', '', '', '', '')`), /frozen/);
  assert.equal((await as(db, null, 'select * from public.public_keys()')).length, 1);
});

test('notes cannot be read before reveal, and only by the recipient', async () => {
  const db = await freshDb();
  const a = await member(db);
  const b = await member(db);
  await setPhase(db, 'writing_opens');
  await send(db, a, b);
  await setPhase(db, 'writing_closes');
  await db.query('select public.close_writing()');
  assert.deepEqual(await as(db, b, 'select * from public.notes'), []);

  await setPhase(db, 'reveal_at');
  assert.equal((await as(db, b, 'select * from public.notes')).length, 1);
  assert.deepEqual(await as(db, a, 'select * from public.notes'), []);
  await as(db, b, 'update public.notes set hidden = true');
  await assert.rejects(as(db, b, `update public.notes set ciphertext = ''`),
    /permission denied/);
});

test('nobody can see how much anyone wrote: no badges, and the counts table is closed', async () => {
  const db = await freshDb();
  const a = await member(db);
  await db.query('insert into public.write_counts values ($1, 79)', [a]);
  await assert.rejects(as(db, a, 'select * from public.badges'), /does not exist/);
  await assert.rejects(as(db, a, 'select * from public.write_counts'), /permission denied/);
});

test('three reports hide a pin, even if it is pinned again', async () => {
  const db = await freshDb();
  const owner = await member(db);
  const others = [await member(db), await member(db), await member(db)];
  await setPhase(db, 'writing_opens');
  await send(db, others[0], owner);
  await setPhase(db, 'writing_closes');
  await db.query('select public.close_writing()');
  await setPhase(db, 'reveal_at');
  const [{ id }] = await as(db, owner, 'select id from public.notes');
  const pin = () => as(db, owner, 'select public.save_page($1, $2, true, $3)',
    ['a quote', 'data:image/jpeg;base64,AAAA',
      JSON.stringify([{ note_id: id, text: 'made up text' }])]);
  await pin();
  assert.deepEqual(await as(db, others[0], 'select * from public.pins'), []);

  await setPhase(db, 'board_at');
  const visible = () => as(db, others[0], 'select * from public.pins');
  assert.equal((await visible()).length, 1);
  for (const reporter of others) {
    await as(db, reporter, 'select public.report($1, $2)', [owner, id]);
  }
  assert.equal((await visible()).length, 0);
  await pin();
  assert.equal((await visible()).length, 0);
});

test('shutdown deletes everything personal', async () => {
  const db = await freshDb();
  await member(db);
  await db.query('select public.shut_down()');
  assert.equal((await db.query('select 1 from public.users')).rows.length, 1);
  await setPhase(db, 'shutdown_at');
  await db.query('select public.shut_down()');
  for (const table of ['public.users', 'auth.users', 'auth.identities']) {
    assert.equal((await db.query(`select 1 from ${table}`)).rows.length, 0, table);
  }
});

test('a classmate in the same division can read the key code, and no one else; nobody can read the joining day', async () => {
  const db = await freshDb();
  const a = await member(db);
  await member(db);
  const other = await member(db, { email: '00aaa500@example.edu' });
  const sql = 'select key_code from public.users';
  assert.equal((await as(db, a, sql)).length, 2);
  assert.equal((await as(db, other, sql)).length, 1);
  await assert.rejects(as(db, a, 'select joined_on from public.users'), /permission denied/);
});
