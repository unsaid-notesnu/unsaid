// The landing page's countdown, stage tracker and status lines. All pure
// functions of the time; tests/web.test.js checks SCHEDULE against the database. Times come from SCHEDULE, so that
// these pass whatever dates a copy sets in web/config.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  SCHEDULE, istLabel, phaseAt, phaseStates, stateLabel, timeLeft,
  statusLine, leftText, lateNotice, inAppBrowser,
} from '../web/landing.js';
import { TIME_ZONE } from '../web/config.js';
import { flip, savedTheme, saveTheme } from '../web/theme.js';

// `ms` after stage `i` starts.
const at = (i, ms = 0) => Date.parse(SCHEDULE[i][1]) + ms;
const MINUTE = 60_000;
const DAY = 86_400_000;

test('stage labels come from the schedule text, with the zone named', () => {
  assert.equal(istLabel('2031-01-03T11:45+05:30'), `3 Jan, 11:45 ${TIME_ZONE}`);
});

test('the current stage is the last one that has started', () => {
  assert.equal(phaseAt(at(0, -MINUTE)), -1);
  assert.equal(phaseAt(at(0)), 0); // starts on the minute
  assert.equal(phaseAt(at(1, -MINUTE)), 0);
  assert.equal(phaseAt(at(2, MINUTE)), 2);
  assert.equal(phaseAt(at(5, DAY)), 5);
});

test('each stage is past, current or upcoming, and labelled in words', () => {
  const before = phaseStates(at(0, -DAY));
  assert.deepEqual(before, Array(6).fill('upcoming'));
  assert.deepEqual(before.map((_, i) => stateLabel(before, i)),
    ['Next', 'Later', 'Later', 'Later', 'Later', 'Later']);

  const writing = phaseStates(at(1, MINUTE));
  assert.deepEqual(writing, ['past', 'current', 'upcoming', 'upcoming', 'upcoming', 'upcoming']);
  assert.deepEqual(writing.map((_, i) => stateLabel(writing, i)),
    ['Done', 'Now', 'Next', 'Later', 'Later', 'Later']);

  // Once everything is deleted the round is over: nothing is "Now".
  assert.deepEqual(phaseStates(at(5, DAY)), Array(6).fill('past'));
});

test('the countdown splits the time to the next stage', () => {
  const left = timeLeft(at(0, -90_000));
  assert.deepEqual(left, { stage: 'Signups open', at: SCHEDULE[0][1], days: 0, hours: 0, minutes: 1, seconds: 30 });
  const long = timeLeft(at(0) - (2 * 86_400 + 4 * 3_600 + 5 * 60 + 6) * 1000);
  assert.deepEqual([long.days, long.hours, long.minutes, long.seconds], [2, 4, 5, 6]);
  assert.equal(timeLeft(at(5)), null);
});

test('the status line says what you can do now', () => {
  assert.equal(statusLine(at(0, -MINUTE)), ''); // the countdown says it
  assert.equal(statusLine(at(0, MINUTE)), 'Signups are open right now.');
  assert.equal(statusLine(at(2, MINUTE)), 'Writing has closed.');
  assert.equal(statusLine(at(5)), 'This round is over. Everything has been deleted.');
});

test('late visitors are told plainly that they cannot take part', () => {
  assert.equal(lateNotice(at(0, MINUTE)), '');
  const late = lateNotice(at(1, MINUTE));
  assert.ok(late.startsWith(`Signups closed on ${istLabel(SCHEDULE[1][1])}.`), late);
  assert.match(late, /If you did not sign up, you cannot write or receive notes/);
  assert.match(lateNotice(at(4, MINUTE)), /cannot write or receive/);
  assert.equal(lateNotice(at(5, DAY)), '');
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
  assert.match(lateNotice(at(1, MINUTE)), /nobody is written to without having agreed/);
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
  assert.deepEqual([...page.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]), ['theme.js', 'when.js']);
  for (const [, src] of page.matchAll(/<img src="([^"]+)"/g)) {
    assert.ok(existsSync(new URL(`../web/${src}`, import.meta.url)), src);
  }
});

test('the Welcome buttons lead to the demo, the panels, the questions and the code', () => {
  const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const list = html.match(/<ul class="explore"[\s\S]*?<\/ul>/)[0];
  for (const href of ['demo.html', 'faq.html', 'https://github.com/YOUR-NAME/YOUR-REPO']) {
    assert.ok(list.includes(`<a href="${href}"`), href);
  }
  const panels = [...list.matchAll(/data-go="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(panels, ['try', 'stages', 'private']);
  for (const panel of panels) assert.ok(html.includes(`data-panel="${panel}"`), panel);
});

test('the late notice stops giving a date once the board is live', () => {
  assert.ok(lateNotice(at(1, MINUTE)).endsWith(`look at the board from ${istLabel(SCHEDULE[4][1])}.`));
  assert.match(lateNotice(at(4, MINUTE)), /look at the board\.$/);
});

test('each stage still to come counts down, and stops when it starts', () => {
  const [, opens] = SCHEDULE[0];
  assert.equal(leftText(opens, at(0, -(3 * DAY - 2 * 3_600_000))), '2d 22h 00m 00s');
  assert.equal(leftText(opens, Date.parse(opens)), '');
  const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  assert.equal(html.match(/class="stage-left"/g).length, SCHEDULE.length);
});
