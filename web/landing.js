// The landing page. Nothing here makes a request: every stage comes from the
// fixed SCHEDULE below and this device's clock.
import * as crypto from './crypto/crypto.js';
import { tabs, fadeEdges } from './screen.js';
import './tips.js';

const el = (id) => document.getElementById(id);

// Same times as the settings table (tests/web.test.js checks).
export const SCHEDULE = [
  ['Signups open', '2026-12-19T19:00+05:30'],
  ['Writing opens', '2026-12-27T12:00+05:30'],
  ['Writing closes', '2026-12-31T09:00+05:30'],
  ['Notes unlock', '2026-12-31T11:45+05:30'],
  ['The board goes live', '2027-01-01T11:45+05:30'],
  ['Everything is deleted', '2027-01-15T00:00+05:30'],
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "27 Dec, 12:00 IST", read straight from the schedule text so the device's
// time zone cannot change it.
export function istLabel(at) {
  const [, month, day, time] = at.match(/^\d{4}-(\d{2})-(\d{2})T(\d{2}:\d{2})/);
  return `${Number(day)} ${MONTHS[month - 1]}, ${time} IST`;
}

// Which stage has most recently started: -1 before signups open, 5 once
// everything is deleted.
export function phaseAt(now) {
  return SCHEDULE.findLastIndex(([, at]) => Date.parse(at) <= now);
}

// Once the last stage starts the round is over, so it is never "current".
export function phaseStates(now) {
  const current = phaseAt(now);
  return SCHEDULE.map((_, i) => (i < current || current === SCHEDULE.length - 1
    ? 'past' : i === current ? 'current' : 'upcoming'));
}

// The word under each marker, so the state is not shown by colour alone.
export function stateLabel(states, i) {
  if (states[i] === 'past') return 'Done';
  if (states[i] === 'current') return 'Now';
  return states.indexOf('upcoming') === i ? 'Next' : 'Later';
}

export function splitTime(at, now) {
  const seconds = Math.max(0, Math.floor((Date.parse(at) - now) / 1000));
  return {
    days: Math.floor(seconds / 86_400),
    hours: Math.floor(seconds / 3_600) % 24,
    minutes: Math.floor(seconds / 60) % 60,
    seconds: seconds % 60,
  };
}
export const pad = (n) => String(n).padStart(2, '0');

export function timeLeft(now) {
  const next = SCHEDULE.find(([, at]) => Date.parse(at) > now);
  return next ? { stage: next[0], at: next[1], ...splitTime(next[1], now) } : null;
}

// "2d 21h 59m 58s", or '' once the time has come.
export function leftText(at, now) {
  if (Date.parse(at) <= now) return '';
  const left = splitTime(at, now);
  return `${left.days}d ${pad(left.hours)}h ${pad(left.minutes)}m ${pad(left.seconds)}s`;
}

export function statusLine(now) {
  return {
    0: 'Signups are open right now.',
    1: 'Writing is open.',
    2: 'Writing has closed.',
    3: 'Notes are open. Sign in to read yours.',
    4: 'The board is live. Download your notes before it goes.',
    5: 'This round is over. Everything has been deleted.',
  }[phaseAt(now)] ?? '';
}

export function lateNotice(now) {
  const phase = phaseAt(now);
  if (phase < 1 || phase >= SCHEDULE.length - 1) return '';
  return `Signups closed on ${istLabel(SCHEDULE[1][1])}. They close before anyone writes, so nobody is written to without having agreed. If you did not sign up, you cannot write or receive notes this round, but you can sign in and look at the board${phase < 4 ? ` from ${istLabel(SCHEDULE[4][1])}` : ''}.`;
}

// Google refuses sign-in inside the browsers built into other apps, which is
// where a shared link often opens.
export const inAppBrowser = (userAgent) => /Instagram|FBA[NV]|Snapchat|LinkedInApp|; wv\)/.test(userAgent);

// Runs every second, but screen readers are told only about a change of stage.
let shownPhase;
function tick() {
  const now = Date.now();
  const phase = phaseAt(now);
  const left = timeLeft(now);

  el('timer').hidden = !left;
  if (left) {
    el('t-days').textContent = left.days;
    el('t-hours').textContent = pad(left.hours);
    el('t-minutes').textContent = pad(left.minutes);
    el('t-seconds').textContent = pad(left.seconds);
    el('t-next').textContent = `until ${left.stage.toLowerCase()}, ${istLabel(left.at)}`;
  }
  el('now-line').textContent = statusLine(now);
  el('stage-now').textContent = statusLine(now) || 'Nothing is open yet. Signups come first.';
  document.querySelectorAll('#phases .stage-left').forEach((p, i) => {
    const left = leftText(SCHEDULE[i][1], now);
    p.textContent = left && `in ${left}`;
  });

  if (phase === shownPhase) return;
  const late = lateNotice(now);
  el('late').textContent = late;
  el('late').hidden = !late;
  el('scope').hidden = phase >= 1; // it says to sign up, which is over by then
  const states = phaseStates(now);
  document.querySelectorAll('#phases > li').forEach((li, i) => {
    li.className = stateLabel(states, i) === 'Next' ? 'upcoming next' : states[i];
    if (states[i] === 'current') li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
    li.querySelector('.state').textContent = stateLabel(states, i);
  });
  if (shownPhase !== undefined) el('stage-change').textContent = statusLine(now);
  shownPhase = phase;
}

function showPanels() {
  const bar = el('panels');
  const screens = tabs(bar, { anywhere: true, onShow: () =>
    bar.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) });
  fadeEdges(bar);
  for (const tab of [...bar.children]) screens.add(tab, el(tab.dataset.panel));
  // The buttons on Welcome that lead to another tab.
  for (const go of document.querySelectorAll('[data-go]')) {
    go.onclick = () => {
      const tab = bar.querySelector(`[data-panel=${go.dataset.go}]`);
      tab.click();
      tab.focus(); // the button just pressed is hidden now
    };
  }
}

async function start() {
  el('in-app').hidden = !inAppBrowser(navigator.userAgent);
  tick();
  setInterval(tick, 1000);
  showPanels();

  await crypto.ready();
  const keys = crypto.throwawayKeys();
  let ciphertext;

  el('seal').disabled = false;
  el('seal').addEventListener('click', () => {
    const text = el('demo-text').value.trim() || el('demo-text').placeholder;
    ciphertext = crypto.sealNote({ text }, keys.publicKey, keys.publicKey);
    el('sealed').textContent = crypto.toBytea(ciphertext).slice(2);
    el('sealed').classList.add('filled');
    el('opened').textContent = '';
    el('open').hidden = false;
  });
  el('open').addEventListener('click', () => {
    el('opened').textContent =
      crypto.openNote(ciphertext, keys.publicKey, keys.privateKey).text;
  });
}

if (globalThis.document) start();
