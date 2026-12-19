// The landing page's countdown, stage tracker and status lines. All pure
// functions of the time; tests/web.test.js checks SCHEDULE against the database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  SCHEDULE, istLabel, phaseAt, phaseStates, stateLabel, timeLeft,
  statusLine, leftText, lateNotice, inAppBrowser,
} from '../web/landing.js';
import { flip, savedTheme, saveTheme } from '../web/theme.js';

const at = (time) => Date.parse(time);

test('stage labels come from the schedule text, in IST', () => {
  assert.equal(istLabel(SCHEDULE[1][1]), '27 Dec, 12:00 IST');
  assert.equal(istLabel(SCHEDULE[4][1]), '1 Jan, 11:45 IST');
});

test('the current stage is the last one that has started', () => {
  assert.equal(phaseAt(at('2026-12-18T10:00+05:30')), -1);
  assert.equal(phaseAt(at('2026-12-19T19:00+05:30')), 0); // starts on the minute
  assert.equal(phaseAt(at('2026-12-27T11:59+05:30')), 0);
  assert.equal(phaseAt(at('2026-12-31T10:00+05:30')), 2);
  assert.equal(phaseAt(at('2027-02-01T00:00+05:30')), 5);
});

test('each stage is past, current or upcoming, and labelled in words', () => {
  const before = phaseStates(at('2026-12-18T10:00+05:30'));
  assert.deepEqual(before, Array(6).fill('upcoming'));
  assert.deepEqual(before.map((_, i) => stateLabel(before, i)),
    ['Next', 'Later', 'Later', 'Later', 'Later', 'Later']);

  const writing = phaseStates(at('2026-12-28T10:00+05:30'));
  assert.deepEqual(writing, ['past', 'current', 'upcoming', 'upcoming', 'upcoming', 'upcoming']);
  assert.deepEqual(writing.map((_, i) => stateLabel(writing, i)),
    ['Done', 'Now', 'Next', 'Later', 'Later', 'Later']);

  // Once everything is deleted the round is over: nothing is "Now".
  assert.deepEqual(phaseStates(at('2027-01-20T00:00+05:30')), Array(6).fill('past'));
});

test('the countdown splits the time to the next stage', () => {
  const left = timeLeft(at('2026-12-19T18:58:30+05:30'));
  assert.deepEqual(left, { stage: 'Signups open', at: SCHEDULE[0][1], days: 0, hours: 0, minutes: 1, seconds: 30 });
  const long = timeLeft(at('2026-12-19T19:00+05:30') - (2 * 86_400 + 4 * 3_600 + 5 * 60 + 6) * 1000);
  assert.deepEqual([long.days, long.hours, long.minutes, long.seconds], [2, 4, 5, 6]);
  assert.equal(timeLeft(at('2027-01-15T00:00+05:30')), null);
});

test('the status line says what you can do now', () => {
  assert.equal(statusLine(at('2026-12-18T06:00+05:30')), ''); // the countdown says it
  assert.equal(statusLine(at('2026-12-27T08:00+05:30')), 'Signups are open right now.');
  assert.equal(statusLine(at('2026-12-31T10:00+05:30')), 'Writing has closed.');
  assert.equal(statusLine(at('2027-01-15T00:00+05:30')), 'This round is over. Everything has been deleted.');
});

test('late visitors are told plainly that they cannot take part', () => {
  assert.equal(lateNotice(at('2026-12-26T10:00+05:30')), '');
  assert.match(lateNotice(at('2026-12-28T10:00+05:30')), /^Signups closed on 27 Dec, 12:00 IST\..* If you did not sign up, you cannot write or receive notes/);
  assert.match(lateNotice(at('2027-01-02T10:00+05:30')), /cannot write or receive/);
  assert.equal(lateNotice(at('2027-01-16T10:00+05:30')), '');
});

test('the ticking digits are not announced, only a change of stage', () => {
  const page = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  assert.match(page, /id="timer"[^>]*role="timer"[^>]*aria-live="off"/);
  assert.match(page, /id="stage-change"[^>]*aria-live="polite"/);
  assert.equal(page.match(/<li class="\w+"><span class="marker">/g).length, SCHEDULE.length);
});

test('the theme switch is a toggle between light and dark, and only the word "dark" is kept', (t) => {
  assert.equal(flip('light'), 'dark');
  assert.equal(flip('dark'), 'light');
  const code = readFileSync(new URL('../web/theme.js', import.meta.url), 'utf8');
  assert.doesNotMatch(code, /sessionStorage|cookie|fetch/);
  assert.equal(savedTheme(), 'light'); // no storage at all, as here: light
  const stored = new Map();
  t.after(() => { delete globalThis.localStorage; });
  globalThis.localStorage = { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v), removeItem: (k) => stored.delete(k) };
  saveTheme('dark');
  assert.deepEqual([...stored], [['theme', 'dark']]);
  assert.equal(savedTheme(), 'dark');
  saveTheme('light');
  assert.equal(stored.size, 0);
});

test('the late notice says why signups close first', () => {
  assert.match(lateNotice(at('2026-12-28T10:00+05:30')), /nobody is written to without having agreed/);
});

test('a warning shows in browsers built into other apps, where Google sign-in fails', () => {
  assert.ok(inAppBrowser('Mozilla/5.0 (iPhone) AppleWebKit/605 Mobile/15E148 Instagram 300.0'));
  assert.ok(inAppBrowser('Mozilla/5.0 (Linux; Android 14; Pixel; wv) AppleWebKit/537 Chrome/120'));
  assert.ok(!inAppBrowser('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537 Chrome/120 Mobile Safari/537'));
});

test('the demo page is pictures only: no connections, no scripts but the theme switch', () => {
  const page = readFileSync(new URL('../web/demo.html', import.meta.url), 'utf8');
  assert.match(page, /default-src 'none'/);
  assert.doesNotMatch(page, /connect-src/);
  assert.deepEqual([...page.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]), ['theme.js']);
  for (const [, src] of page.matchAll(/<img src="([^"]+)"/g)) {
    assert.ok(existsSync(new URL(`../web/${src}`, import.meta.url)), src);
  }
});

test('the Welcome buttons lead to the demo, the panels, the questions and the code', () => {
  const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const list = html.match(/<ul class="explore"[\s\S]*?<\/ul>/)[0];
  for (const href of ['demo.html', 'faq.html', 'https://github.com/unsaid-notesnu/unsaid']) {
    assert.ok(list.includes(`<a href="${href}"`), href);
  }
  const panels = [...list.matchAll(/data-go="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(panels, ['try', 'stages', 'private']);
  for (const panel of panels) assert.ok(html.includes(`data-panel="${panel}"`), panel);
});

test('the late notice stops giving a date once the board is live', () => {
  assert.match(lateNotice(at('2026-12-28T10:00+05:30')), /look at the board from 1 Jan, 11:45 IST\.$/);
  assert.match(lateNotice(at('2027-01-02T10:00+05:30')), /look at the board\.$/);
});

test('each stage still to come counts down, and stops when it starts', () => {
  const [, opens] = SCHEDULE[0];
  assert.equal(leftText(opens, at('2026-12-16T21:00+05:30')), '2d 22h 00m 00s');
  assert.equal(leftText(opens, at(opens)), '');
  const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  assert.equal(html.match(/class="stage-left"/g).length, SCHEDULE.length);
});
