// Reading your notes. They are opened here, with a key that stays in memory.
import * as crypto from './crypto/crypto.js';
import { request, serverNow } from './api.js';
import { h, button, arrow, attempt, sayOk, iconButton, DICE } from './dom.js';
import { shortcuts, isTouch } from './screen.js';
import { attachSwipe } from './deck.js';
import { tip } from './tips.js';
import { peek } from './peek.js';
import { when } from './when.js';

// crypto.js says only "wrong passphrase"; say what to do about it.
function unlock(words, locked) {
  try {
    return crypto.unlock(words, locked);
  } catch (error) {
    if (error.message !== 'wrong passphrase') throw error;
    throw new Error('Those words do not open your notes. Check the spelling and the order, then try again.');
  }
}

export function openAll(rows, publicKey, privateKey) {
  return rows.map((row) => {
    try {
      return { ...row, ...crypto.openNote(crypto.fromBytea(row.ciphertext), publicKey, privateKey) };
    } catch {
      return { ...row, text: 'This note could not be opened.', signedAs: '', broken: true };
    }
  });
}

// revealAt: when notes unlock, so an empty inbox before then is not misread.
// onOpen(notes) runs once the notes are unlocked.
// onHide() runs each time a note is hidden or restored.
export function showInbox(token, root, key, revealAt, onOpen, onHide) {
  const passphrase = h('input', { type: 'password', autocomplete: 'off', className: 'words', ariaLabel: 'Your passphrase', placeholder: 'your four words' });
  const field = peek(passphrase);
  const problem = h('p', { role: 'alert' });
  const open = button('Open my notes', attempt(problem, async () => {
    if (!passphrase.value.trim()) return passphrase.focus();
    sayOk(problem, 'Unlocking. This takes a few seconds. If the page closes or reloads, use a laptop or another device.');
    await new Promise((resolve) => setTimeout(resolve, 50));
    const publicKey = crypto.fromBytea(key.public_key);
    const privateKey = unlock(passphrase.value, {
      kdfSalt: crypto.fromBytea(key.kdf_salt),
      keyNonce: crypto.fromBytea(key.key_nonce),
      lockedPrivateKey: crypto.fromBytea(key.locked_private_key),
    });
    passphrase.value = '';
    const rows = await request(token, 'rest/v1/notes?select=id,ciphertext,hidden&order=id');
    problem.textContent = '';
    // Only the database's clock decides whether notes are out yet.
    const early = !rows.length && Date.parse(revealAt) > await serverNow(token);
    const notes = openAll(rows, publicKey, privateKey);
    list(notes, early);
    onOpen(notes.filter((n) => !n.broken));
  }));
  passphrase.onkeydown = (event) => { if (event.key === 'Enter') open.click(); };

  function list(notes, early) {
    if (!notes.length) {
      root.replaceChildren(h('p', { className: 'say', textContent: early
        ? `Your notes are not unlocked yet. Reload this page after ${when(3)}.`
        : 'No notes came in this time. Your page can still have a photo and a quote.' }));
      return;
    }
    root.replaceChildren(carousel(token, notes, problem, onHide), problem);
  }

  root.replaceChildren(h('div', { className: 'unlock' },
    h('h2', { textContent: 'Your notes are ready' }),
    field, h('p', { className: 'row' }, open,
      tip('What happens now?', 'This browser downloads your sealed notes and opens them here. Your passphrase is never sent, so nobody can open them for you. It takes a few seconds on purpose, to make guessing slow.', 'Your key, locked by a passphrase we do not have, and your notes, still sealed.')),
    problem));
  if (!isTouch()) passphrase.focus();
}

// The same five sticky colours as the Board. A note keeps its colour whether or
// not others are hidden, because the colour comes from its place in the full list.
const colourOf = (notes, note) => `c${notes.indexOf(note) % 5}`;
const excerpt = (text) => (text.length > 40 ? `${text.slice(0, 40)}\u2026` : text);

// An eye with a line through it.
const HIDE = ['M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M4 4l16 16'];

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// A copy of the whole card, words and all, travels from the stack (`big`) to
// its small square in the pile (`small`); with `back` it comes out of the
// pile. `done` runs when it gets there.
function fly(card, big, small, back, done) {
  if (calm()) return done();
  const ghost = card.cloneNode(true);
  ghost.classList.add('ghost');
  ghost.inert = true;
  Object.assign(ghost.style, { left: `${big.left}px`, top: `${big.top}px`, width: `${big.width}px`, height: `${big.height}px` });
  document.body.append(ghost);
  // One scale for both directions, so the words shrink without being squashed.
  const dx = small.left + small.width / 2 - (big.left + big.width / 2);
  const dy = small.top + small.height / 2 - (big.top + big.height / 2);
  const frames = [{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${small.width / big.width})` }];
  if (back) frames.reverse();
  const landed = () => { ghost.remove(); done(); };
  const run = ghost.animate(frames, { duration: 600, easing: 'ease-in-out', fill: 'forwards' });
  run.onfinish = landed;
  run.oncancel = landed;
}

// The top card swings out to the right and tucks in behind the stack; with
// `back` it does the same in reverse, coming out from behind onto the top.
function swing(el, back, under) {
  if (!el || calm()) return;
  el.getAnimations().forEach((a) => a.cancel());
  const side = 'translateX(70%) rotate(9deg)';
  const frames = [
    { offset: 0, transform: 'none', zIndex: 5, opacity: 1 },
    { offset: 0.5, transform: side, zIndex: 5, opacity: 1 },
    { offset: 0.5, transform: side, zIndex: 0, opacity: 1 }, // now behind the rest
    { offset: 1, transform: 'translate(-0.5rem, 0.9rem) rotate(-3deg)', zIndex: 0, opacity: 1 },
  ];
  if (back) frames.reverse().forEach((frame) => { frame.offset = 1 - frame.offset; });
  // `flying` keeps the words showing: on the card that moves, and going back
  // on the one it lands on, so neither turns blank half way.
  const shown = [el, under].filter(Boolean);
  shown.forEach((card) => card.classList.add('flying'));
  const done = () => shown.forEach((card) => card.classList.remove('flying'));
  const run = el.animate(frames, { duration: 550, easing: 'ease-in-out' });
  run.onfinish = done;
  run.oncancel = done;
}

// Notes as a stack of sticky cards: the one being read is on top, the next
// ones peek out from under it. Hidden notes sit in a pile below.
// "Note 3" shows where you are, never a total (rule 6): no "3 of 12", no bar. The only update a note allows is its `hidden` flag.
export function carousel(token, notes, problem, onHide = () => {}) {
  const open = () => notes.filter((n) => !n.hidden);
  let now = open()[0];
  let cards = []; // [{ note, el }] for the notes in view
  let shown = ''; // which notes the stack was last built from

  const stage = h('div', { className: 'carousel', tabIndex: -1 });
  const track = h('div', { className: 'track' });
  stage.append(track);
  const empty = h('p', { className: 'say', textContent: 'Nothing here. Every note is in the hidden pile below.' });
  const back = arrow('\u2039', 'Previous note', () => move(-1));
  const on = arrow('\u203A', 'Next note', () => move(1));
  const random = iconButton(DICE, 'Random note', () => {
    const others = open().filter((n) => n !== now);
    if (others.length) go(others[Math.floor(Math.random() * others.length)]);
  }, 'quiet', 'Random');
  const place = h('p', { className: 'small place', ariaLive: 'polite' });
  const pileList = h('ul', { className: 'pile-list' });
  const pile = h('section', { className: 'discard', ariaLabel: 'Hidden notes' },
    h('h2', { textContent: 'Hidden pile' }), pileList);

  const draw = (note) => {
    const hide = iconButton(HIDE, 'Hide this note', () => setHidden(note, true), 'quiet', 'Hide');
    hide.classList.add('hide-note');
    return h('div', { className: `paper ${colourOf(notes, note)}` },
      // The text scrolls inside the card when it is long; the foot stays put.
      h('div', { className: 'paper-body' }, h('p', { className: 'note', textContent: note.text })),
      h('div', { className: 'paper-foot' },
        note.signedAs ? h('p', { className: 'small' }, `Signed ${note.signedAs} \u00b7 `,
          tip('not checked', 'The site signs with the name on the sender\'s account, but someone who changed the page could put any name here.')) : h('span'),
        hide));
  };

  function paint() {
    const list = open();
    if (!list.includes(now)) now = list[0];
    const key = list.map((n) => n.id).join();
    if (key !== shown) {
      shown = key;
      cards = list.map((note) => ({ note, el: draw(note) }));
      track.replaceChildren(...cards.map((c) => c.el));
    }
    const at = list.indexOf(now);
    cards.forEach(({ note, el }, i) => {
      const depth = i - at;
      const here = depth === 0;
      el.classList.toggle('on', here);
      el.classList.toggle('next1', depth === 1);
      el.classList.toggle('next2', depth === 2);
      el.classList.toggle('gone', depth < 0);
      el.classList.toggle('under', depth > 2);
      el.inert = !here; // only the top card can be read, focused or pressed
      if (here) el.querySelector('.paper-body').scrollTop = 0;
    });
    stage.hidden = !list.length;
    empty.hidden = list.length > 0;
    back.disabled = at <= 0;
    on.disabled = at < 0 || at >= list.length - 1;
    random.disabled = list.length < 2;
    place.textContent = at >= 0 ? `Note ${at + 1}` : '';

    const hidden = notes.filter((n) => n.hidden);
    pileList.replaceChildren(...(hidden.length
      ? hidden.map((n) => {
        const mini = h('button', { type: 'button', className: `mini ${colourOf(notes, n)}`,
          ariaLabel: `Restore: ${excerpt(n.text)}`, onclick: () => setHidden(n, false) },
        h('span', { className: 'mini-text', textContent: excerpt(n.text) }),
        h('span', { className: 'mini-restore', textContent: 'Restore' }));
        mini.dataset.id = n.id;
        return h('li', {}, mini);
      })
      : [h('li', { className: 'small', textContent: 'Empty. Hide a note and it lands here.' })]));
  }

  // Forward, the card being left goes to the back; backward, the one wanted
  // comes out from the back.
  function go(note) {
    const list = open();
    const back = list.indexOf(note) < list.indexOf(now);
    const from = now;
    now = note;
    paint();
    const cardOf = (n) => cards.find((c) => c.note === n)?.el;
    swing(cardOf(back ? note : from), back, back ? cardOf(from) : null);
  }

  function move(by) {
    const list = open();
    const to = list[list.indexOf(now) + by];
    if (to) go(to);
  }

  const setHidden = (note, hidden) => attempt(problem, () => change(note, hidden))();
  async function change(note, hidden) {
    const list = open();
    const at = list.indexOf(note);
    await request(token, `rest/v1/notes?id=eq.${note.id}`, { hidden }, 'PATCH');
    note.hidden = hidden;
    onHide();
    const miniOf = () => pileList.querySelector(`[data-id="${note.id}"]`);
    const top = stage.querySelector('.paper.on');
    const rect = top?.getBoundingClientRect(); // measured before anything is redrawn
    if (hidden) {
      // Hiding moves to the next note (or the one before it).
      now = list[at + 1] ?? list[at - 1];
      paint();
      const mini = miniOf();
      if (!top || !mini) return;
      mini.style.visibility = 'hidden'; // until the card gets there
      return fly(top, rect, mini.getBoundingClientRect(), false, () => { mini.style.visibility = ''; });
    }
    // Restoring: the stack stays as it is, words and all, while the card comes
    // out of the pile and lands on it.
    const show = () => { now = note; paint(); };
    const mini = miniOf();
    if (!top || !mini) return show();
    const card = draw(note);
    card.classList.add('on');
    const from = mini.getBoundingClientRect();
    mini.style.visibility = 'hidden';
    fly(card, rect, from, true, show);
  }

  attachSwipe(stage, (way) => move(way === 'next' ? 1 : -1));

  const root = h('div', { className: 'inbox' }, h('div', { className: 'stack-top' }, place, random), stage, empty,
    h('div', { className: 'bar' }, back, on), pile,
    h('p', { className: 'small hint', textContent:
      `${isTouch() ? 'Swipe' : 'Use the arrow keys'} to move between notes. Hidden notes can always be restored.` }));
  shortcuts(root, {
    ArrowLeft: () => move(-1),
    ArrowRight: () => move(1),
    ArrowUp: () => stage.querySelector('.on .paper-body')?.scrollBy({ top: -80 }),
    ArrowDown: () => stage.querySelector('.on .paper-body')?.scrollBy({ top: 80 }),
  });
  paint();
  return root;
}
