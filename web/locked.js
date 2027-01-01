// Tabs for screens that are not open to this visitor yet, saying why. The
// database enforces every stage; this only explains. It makes no request.
import { h, button } from './dom.js';
import { addPanel } from './nav.js';
import { SCHEDULE, istLabel, leftText } from './landing.js';
import { signIn } from './api.js';
import { showTotalIn } from './total.js';

// One or two lines on what each locked screen will do.
export const ABOUT = {
  Waiting: 'Writing has closed. Any notes written to you are waiting, still sealed.',
  Write: 'Write anyone in your group an anonymous note, one for each person. It is sealed on your device, and it cannot be changed once sent.',
  Notes: 'The notes written to you. Your passphrase opens them here, and you can hide any of them.',
  'My page': 'Your page on the board: a photo, a quote and up to five notes you choose to pin.',
  Board: 'The pages of everyone who published one, each with its owner\u2019s photo, quote and pinned notes.',
  Feedback: 'One anonymous message from each member about how it went.',
};

// The screens in order, each with the index in SCHEDULE of the stage that
// opens it.
export const SCREENS = [
  ['Write', 1], ['Notes', 3], ['My page', 3], ['Board', 4], ['Feedback', 4],
];

function countdownText(at, signedIn) {
  if (Date.now() >= Date.parse(SCHEDULE.at(-1)[1])) return 'This round is over.';
  // Signed out, a reload would not open it; the sign-in button is below.
  if (Date.parse(at) - Date.now() < 1000) return signedIn ? 'It is open now. Reload this page.' : '';
  return leftText(at, Date.now());
}

let timer;
function tickAll() {
  for (const el of document.querySelectorAll('.lock-count')) {
    el.textContent = countdownText(el.dataset.at, el.dataset.signedIn);
  }
}

// What goes inside a locked screen. `stage` is an index into SCHEDULE.
export function lockedBody(stage, signedIn, label) {
  const [name, at] = SCHEDULE[stage];
  const count = h('p', { className: 'lock-count', textContent: countdownText(at, signedIn) });
  count.dataset.at = at;
  count.dataset.signedIn = signedIn ? 'yes' : '';
  timer ??= setInterval(tickAll, 1000);
  const total = h('p', { className: 'small lock-total', hidden: true });
  showTotalIn(total);
  return h('div', { className: 'say lock' },
    h('h2', { textContent: signedIn ? 'Not open yet' : 'You need an account first' }),
    ABOUT[label] && h('p', { className: 'lock-about', textContent: ABOUT[label] }),
    !signedIn && h('p', { textContent: 'Sign in with your college account to use this screen.' }),
    h('p', { className: 'small', textContent: `${name}: ${istLabel(at)}` }),
    count,
    total,
    !signedIn && button('Sign in with your college account', signIn));
}

export function addLockedTabs(list, signedIn) {
  for (const [label, stage] of list) {
    addPanel(label, [lockedBody(stage, signedIn, label)], { open: false });
  }
}
