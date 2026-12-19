// The locked previews, the public total line and the joined-people strip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SAMPLE_PEOPLE, SAMPLE_NOTES } from '../web/preview.js';
import { joinedTotal, totalText } from '../web/total.js';

const source = (file) => readFileSync(new URL(`../web/${file}`, import.meta.url), 'utf8');

test('preview screens are static: no requests, no HTML strings, no storage', () => {
  const code = source('preview.js');
  assert.doesNotMatch(code, /fetch\(|request\(|innerHTML|insertAdjacentHTML|Storage|import .*api\.js/);
  assert.match(code, /setAttribute\('inert'/); // nothing in a sample can be used
});

test('sample data is made up and marked', () => {
  for (const p of SAMPLE_PEOPLE) assert.match(p.roll, /^25bce99\d$/);
  assert.match(SAMPLE_PEOPLE.map((p) => p.name).join(' '), /Sample|Example|Placeholder/);
  for (const note of SAMPLE_NOTES) assert.match(note, /^Sample note/);
});

test('preview styles live in preview.css, linked from index.html', () => {
  assert.match(source('index.html'), /href="preview\.css"/);
  assert.doesNotMatch(source('style.css'), /preview-/);
});

test('the guest screen asks only for eligibility, rough counts and the board', () => {
  const code = source('guest.js') + source('signups.js');
  const asked = [...code.matchAll(/rest\/v1\/([\w/?=,.&]+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(asked)].sort(), ['rpc/eligible_to_join', 'rpc/signup_counts', 'rpc/signup_total', 'settings?select=writing_opens,board_at,shutdown_at']);
});

test('the landing line asks for the total once, with no sign-in, and hides on any failure', async (t) => {
  const calls = [];
  const reply = (body, status = 200) => t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([url, options]);
    return new Response(JSON.stringify(body), { status });
  });
  t.mock.method(Date, 'now', () => Date.parse('2026-12-23T00:00:00+05:30'));
  reply(30);
  assert.equal(await joinedTotal(), 30);
  assert.match(calls[0][0], /rpc\/signup_total$/);
  assert.equal(calls[0][1].headers.Authorization, undefined);
  t.mock.restoreAll();
  t.mock.method(Date, 'now', () => Date.parse('2026-12-23T00:00:00+05:30'));
  reply({ message: 'no' }, 500);
  assert.equal(await joinedTotal(), null);
  t.mock.restoreAll();
  t.mock.method(Date, 'now', () => Date.parse('2026-12-18T00:00:00+05:30'));
  reply(7);
  assert.equal(await joinedTotal(), null); // before signups open: nothing shown
  assert.equal(totalText(10), '10+ people have already signed up');
  assert.equal(totalText(30), '30+ people have already signed up');
  assert.doesNotMatch(source('total.js'), /innerHTML|setInterval/);
});

test('the Notes sample reuses the real carousel cards and the badge sits outside the text', () => {
  const code = source('preview.js');
  assert.match(code, /className: `paper c\$\{i\}/);
  assert.match(code, /preview-badge/);
  assert.doesNotMatch(source('preview.css'), /SAMPLE'; position: absolute/);
  assert.doesNotMatch(code, /of \d|\btotal\b.*Note/); // no received total (rule 6)
});
