// What a signed-in member sees, by stage of the schedule. The database
// enforces every stage; this only chooses what to draw.
import * as crypto from './crypto/crypto.js';
import { request, serverNow, forgetTokens } from './api.js';
import { h, button, attempt } from './dom.js';
import { showSignup } from './signup.js';
import { showWriting, frozenKeys } from './write.js';
import { keyChanged, rememberKey, remembered } from './remember.js';
import { addGuestBoard, boardLine } from './guest.js';
import { showInbox } from './inbox.js';
import { showBoard, showWaitingBoard } from './board.js';
import { showFeedback } from './finale.js';
import { showPageEditor } from './page.js';
import { showJoined } from './signups.js';
import { drawThanks } from './thanks.js';
import { addMemberTab, addPanel, fill, onTab, openAtLoad } from './nav.js';
import { explain } from './tips.js';
import { addLockedTabs, lockedBody, SCREENS } from './locked.js';
import { day } from './when.js';

const el = (id) => document.getElementById(id);

// Screens not open yet at each stage (while waiting, Notes is the first tab).
const NOT_YET = { signup: SCREENS, writing: SCREENS.slice(1), waiting: SCREENS.slice(2) };

export function stage(settings, now) {
  const reached = (name) => now >= Date.parse(settings[name]);
  if (reached('shutdown_at')) return 'over';
  if (reached('board_at')) return 'board';
  if (reached('reveal_at')) return 'reveal';
  if (reached('writing_closes')) return 'waiting';
  if (reached('writing_opens')) return 'writing';
  return 'signup';
}

// The foot of every signed-in screen: what the database holds at this stage,
// and which keys work here. Keep this in step with docs/PRIVACY.md.
const ALWAYS = 'Your name, email, roll number, public key, and your private key locked by a passphrase we do not have.';
const HELD = {
  signup: [ALWAYS, 'Nothing has been written yet. Your passphrase never leaves this browser.'],
  writing: [`${ALWAYS} Sealed notes, a list of who you have written to, and how many notes you wrote.`,
    'Whoever runs the database can see who you wrote to, but not what. The list and the count are deleted when writing closes.'],
  waiting: [`${ALWAYS} Sealed notes with no sender.`,
    'The list of who wrote to whom has been deleted. Nobody can fetch notes yet, not even you.'],
  reveal: [`${ALWAYS} Sealed notes with no sender, and anything you put on your page.`,
    'Notes are opened in your browser. Only what you pin is uploaded as readable text.'],
  board: [`${ALWAYS} Sealed notes, pages, pinned notes as readable text, feedback with no name, and who reported what.`,
    `Everything in the database is deleted on ${day(5)}. Download your notes before then.`],
};
const FIRST_TAB = {
  signup: 'Sign up', writing: 'Write', waiting: 'Notes', reveal: 'Notes', board: 'Notes', over: 'Notes',
};
// The keys that work on each tab, once that tab is in use.
const NOTE_KEYS = '← → turn notes   ↑ ↓ scroll';
const KEYS = {
  writing: { Write: '← → next person   / find   Ctrl + Enter send' },
  reveal: { Notes: NOTE_KEYS },
  board: { Notes: NOTE_KEYS, Board: '← → turn cards   ↑ ↓ scroll' },
};
function showFoot(now) {
  const held = el('held');
  held.hidden = !HELD[now];
  if (HELD[now]) explain(held, HELD[now][1], HELD[now][0]);
}

// Checks your own key on every signed-in visit, at every stage. `changed`:
// the key OR the member ID differs from what this device remembers for your
// sign-in. `unpublished`: keys.json is out and it does not hold your key under
// the member ID the database gives you now, or under the one this device
// remembers (so a database that remaps your member ID is caught either way).
export async function checkOwnKey(token, myId) {
  const [key] = await request(token, 'rest/v1/rpc/my_key', {});
  if (!key?.public_key) return { key, changed: false, unpublished: false };
  const frozen = await frozenKeys().catch(() => null); // not published yet
  const changed = keyChanged(myId, key.public_key, key.member_id);
  const seen = remembered(myId);
  return {
    key,
    changed,
    unpublished: Boolean(frozen) && (frozen[key.member_id] !== key.public_key
      || frozen[seen.memberId] !== seen.publicKey),
  };
}

// Before writing opens a changed key can be an honest new passphrase, so the
// member may accept it. After that keys are frozen: it can only mean the
// database was changed, so there is no way to dismiss it.
function showKeyWarnings(myId, { key, changed, unpublished }, now) {
  const open = now === 'signup';
  el('published-warning').hidden = !unpublished;
  el('key-warning').hidden = !changed;
  el('key-changed-open').hidden = !open;
  el('key-changed-frozen').hidden = open;
  el('accept-key').hidden = !open;
  el('accept-key').onclick = () => {
    rememberKey(myId, key.public_key, key.member_id);
    el('key-warning').hidden = true;
  };
}

// Your own key code. Shown from the key this device remembers when there is
// one, because the database could have swapped its copy (a differing key
// already raises the warning above). Falls back to the database's key.
function showOwnKeyCode(key, myId) {
  const mine = remembered(myId);
  const code = (publicKey) => crypto.keyCode(crypto.fromBytea(publicKey));
  el('own-key-code').textContent = code(mine ? mine.publicKey : key.public_key);
  el('own-key').hidden = false;
}

// myId is the sign-in (auth) ID.
export async function showMember(token, myId) {
  await crypto.ready();
  const [settings] = await request(token, 'rest/v1/settings?select=*');
  const now = stage(settings, await serverNow(token));
  const root = el('stage');
  const say = (text) => root.replaceChildren(h('p', { className: 'say', textContent: text }));
  say('Loading…');
  showFoot(now);

  const first = addMemberTab(FIRST_TAB[now], root);
  // Deleting an account: possible until the reveal (0003_join_and_keys.sql).
  const deleteAccount = (question) => {
    const problem = h('span', { role: 'alert' });
    const remove = button('Delete my account', attempt(problem, async () => {
      if (!confirm(question)) return;
      await request(token, 'rest/v1/rpc/leave', {});
      forgetTokens();
      window.onbeforeunload = null;
      history.replaceState(null, '');
      location.reload();
    }));
    remove.className = 'text';
    return [remove, problem];
  };
  // Any touch, click or key inside the member area means the person is already
  // doing something (like typing their passphrase), so we must not move them.
  let touched = false;
  for (const type of ['pointerdown', 'keydown', 'focusin']) {
    el('member').addEventListener(type, () => { touched = true; }, { capture: true });
  }

  if (now === 'over') return say('This round is over and everything has been deleted.');

  showJoined(token); // on Home, under the countdown
  if (now === 'writing' || now === 'waiting') {
    el('leave').replaceChildren(...deleteAccount(
      'Delete your account, your keys and every note written to you? Signups are closed, so you cannot join again.'));
    el('leave').hidden = false;
  }

  // The thank-you screen has no tab: it opens from the footer link (from the
  // reveal on) and by itself once after feedback.
  const thanks = addPanel('Thank you', [], { open: false, last: true, hidden: true });
  drawThanks(thanks.panel);
  el('thanks-link').hidden = Boolean(NOT_YET[now]);
  el('thanks-link').onclick = () => thanks.tab.click();

  const checked = await checkOwnKey(token, myId);
  showKeyWarnings(myId, checked, now);
  const { key } = checked;
  const takingPart = now === 'signup' || key?.public_key; // with no keys, only the board is ahead
  if (NOT_YET[now]) addLockedTabs(takingPart ? NOT_YET[now] : [['Board', 4]], true);
  if (now !== 'signup' && key?.public_key) showOwnKeyCode(key, myId);

  if (now === 'signup') {
    el('signup').hidden = false;
    root.className = 'under'; // the signup steps fill the screen, this sits below
    await showSignup(token, key, myId);
    root.replaceChildren();
    el('extra').replaceChildren(...deleteAccount('Delete your account and keys? You can sign up again until writing opens.'));
    return;
  }

  if (!key?.public_key) {
    say('You did not create your keys before writing opened, so there are no notes for you this round. '
      + boardLine(now === 'board'));
    // Earlier stages already have a locked Board tab.
    if (!NOT_YET[now]) await addGuestBoard(token, now === 'board');
    return;
  }
  onTab((label) => { el('keys-hint').textContent = KEYS[now]?.[label] ?? ''; });
  if (now === 'writing') return fill(root, (where) => showWriting(token, where, myId));
  if (now === 'waiting') return root.replaceChildren(lockedBody(3, true, 'Waiting'));

  // Your page needs your opened notes, so it says so until they are unlocked.
  const page = addPanel('My page', [h('div', { className: 'say' },
    button('Open your notes first', () => first.click()))]).panel;
  let board, drawBoard;
  const me = {
    name: el('welcome').textContent,
    onSaved: () => fill(board.panel, drawBoard),
    openBoard: () => board.tab.onclick(),
  };
  showInbox(token, root, key, settings.reveal_at, (notes) =>
    fill(page, (where) => showPageEditor(token, where, notes, me)), () => me.refresh?.());
  touched = false; // the passphrase box takes the focus by itself, which is not the person
  // Until the board is live, the Board tab shows your own page and nothing else.
  drawBoard = now === 'board' ? (where) => showBoard(token, where, { myId })
    : (where) => showWaitingBoard(token, where, { myId, name: el('welcome').textContent });
  board = addPanel('Board', [], { open: false });
  if (now !== 'board') {
    addLockedTabs(SCREENS.slice(4), true);
    return fill(board.panel, drawBoard);
  }

  const feedback = h('div', { className: 'finale-feedback' });
  addPanel('Feedback', [feedback]).panel.classList.add('finale');
  // A small card pointing to the thank-you screen. It stays until closed or
  // opened, and nothing is stored, so it is back on the next visit.
  const nudge = h('aside', { className: 'thanks-nudge', ariaLabel: 'Thank you' },
    h('p', { textContent: 'Thank you for being part of this.' }),
    button('Read more', () => { nudge.remove(); thanks.tab.click(); }),
    button('Close', () => nudge.remove(), true));
  el('member').append(nudge);
  await Promise.all([
    fill(board.panel, drawBoard),
    fill(feedback, (where) => showFeedback(token, where, () => thanks.tab.click())),
  ]);
  // Once the board is live the yearbook is what people came for, but only if
  // the person has not started doing something: clicking a tab here would
  // wipe a half-typed passphrase and steal focus. Runs once, after load.
  if (!el('member').hidden && !touched) openAtLoad(board.tab);
}
