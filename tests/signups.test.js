// Joined counts, and the Signups and Thank-you screens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb, as, signIn, member, setPhase } from './db.js';
import { vague } from '../web/signups.js';
import { PARAGRAPHS, COUNSELLING } from '../web/thanks.js';

const named = (n) => ({ email: `00aaa${n}@nirmauni.ac.in`, name: `Friend Number${n}` });

test('nobody can list who has joined: there is no signups()', async () => {
  const db = await freshDb();
  const a = await member(db, named('001'));
  const waiting = await signIn(db, named('003')); // eligible roll, not joined
  for (const who of [a, waiting, null]) {
    await assert.rejects(as(db, who, 'select * from public.signups()'), /does not exist/);
  }
});

test('counts read as rough numbers', () => {
  assert.equal(vague(0), 'fewer than 10');
  assert.equal(vague(10), '10+');
  assert.equal(vague(40), '40+');
});

test('the thank-you text names the helpline and the counselling cell, with a way to reach each', () => {
  const text = PARAGRAPHS.join(' ');
  assert.match(text, /Tele-MANAS/);
  assert.match(text, /Counselling Centre/);
  assert.match(COUNSELLING, /@nirmauni\.ac\.in$/); // not a placeholder
  assert.match(readFileSync(new URL('../web/thanks.js', import.meta.url), 'utf8'), /tel:14416/);
});

test('there is no Signups page: the counts sit under the countdown on Home', () => {
  const source = (file) => readFileSync(new URL(`../web/${file}`, import.meta.url), 'utf8');
  assert.doesNotMatch(source('member.js'), /addPanel\('Signups'/);
  const clock = source('index.html').match(/<div class="clock">[\s\S]*?<\/div>\n      <p id="scope"/)[0].replace(/\r/g, '');
  assert.ok(clock.indexOf('id="timer"') < clock.indexOf('id="joined-total"'));
  assert.ok(clock.includes('id="joined-divisions"'));
});

test('the new screens draw database values as text and make no other requests', () => {
  for (const file of ['signups', 'thanks']) {
    const code = readFileSync(new URL(`../web/${file}.js`, import.meta.url), 'utf8');
    assert.doesNotMatch(code, /innerHTML|insertAdjacentHTML|fetch\(/);
  }
});

test('only a student who could still join is eligible', async () => {
  const db = await freshDb();
  const ask = async (who) => (await as(db, who, 'select public.eligible_to_join() as ok'))[0].ok;
  const waiting = await signIn(db, named('003'));
  assert.equal(await ask(waiting), true);
  assert.equal(await ask(await signIn(db, { email: '99zzz999@nirmauni.ac.in' })), false); // not on the class list
  await setPhase(db, 'writing_opens'); // too late to join
  assert.equal(await ask(waiting), false);
});

test('any student account can read rough joined counts per division, never exact ones', async () => {
  const db = await freshDb();
  for (let i = 10; i < 23; i++) await member(db, named(String(100 + i).slice(-3))); // 13 in A
  await member(db, named('500'));
  await signIn(db, named('003')); // never made keys: not counted
  const visitor = await signIn(db, { email: '99zzz999@nirmauni.ac.in' });
  const rows = await as(db, visitor, 'select * from public.signup_counts()');
  assert.deepEqual(rows.filter((r) => ['A', 'B'].includes(r.division)),
    [{ division: 'A', joined: 10 }, { division: 'B', joined: 0 }]);
  for (const who of [null, await signIn(db, { email: 'x@example.com', custom_claims: {} })]) {
    await assert.rejects(as(db, who, 'select * from public.signup_counts()'));
  }
});

test('anonymous callers can read only the total, and are refused everything else', async () => {
  const db = await freshDb();
  await member(db, named('001'));
  await member(db, named('500'));
  await signIn(db, named('003')); // never made keys: not counted
  assert.deepEqual(await as(db, null, 'select public.signup_total() as n'), [{ n: 0 }]); // 2 joined: rounded down to a multiple of 10
  for (let i = 10; i < 23; i++) await member(db, named(String(100 + i)));
  assert.deepEqual(await as(db, null, 'select public.signup_total() as n'), [{ n: 10 }]); // 15 joined: rounds down to 10
  const refused = ['public.signup_counts()', 'public.final_stats()',
    'public.feedback_list()', 'public.board()', 'public.my_key()',
    'public.find_classmate(\'abc\')', 'public.eligible_to_join()'];
  for (const call of refused) {
    await assert.rejects(as(db, null, `select * from ${call}`), undefined, call);
  }
  for (const table of ['users', 'notes', 'sent', 'note_queue', 'write_counts', 'pages',
    'pins', 'reports', 'feedback', 'feedback_sent']) {
    let rows;
    try { rows = await as(db, null, `select * from public.${table}`); } catch { rows = []; }
    assert.deepEqual(rows, [], table);
  }
});

test('the thank-you screen is a footer link, not a visible tab, and still opens after feedback', () => {
  const member = readFileSync(new URL('../web/member.js', import.meta.url), 'utf8');
  const nav = readFileSync(new URL('../web/nav.js', import.meta.url), 'utf8');
  assert.match(member, /addPanel\('Thank you', \[\], \{[^}]*hidden: true/);
  assert.match(member, /thanks-link'\)\.onclick = \(\) => thanks\.tab\.click\(\)/);
  assert.match(member, /showFeedback\(token, where, \(\) => thanks\.tab\.click\(\)\)/);
  assert.match(member, /thanks-link'\)\.hidden = Boolean\(NOT_YET\[now\]\)/); // shown from the reveal on
  assert.match(nav, /tab\.hidden = Boolean\(options\.hidden\)/);
});
