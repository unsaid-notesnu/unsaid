// Writing notes. A note is sealed here, to the key published in keys.json,
// before anything is uploaded.
//
// Progress counts only the notes YOU have sent (your own `sent` row), never
// notes received (rule 6). Drafts live in memory only, never on disk.
import * as crypto from './crypto/crypto.js';
import { request } from './api.js';
import { h, button, arrow, attempt, tick } from './dom.js';
import { byRoll, rollLabel, startAfter, step, attachSwipe } from './deck.js';
import { shortcuts, split, isTouch } from './screen.js';
import { tip } from './tips.js';

// The keys frozen when writing opened: { member_id: public key }.
export async function frozenKeys() {
  const response = await fetch('keys.json', { cache: 'no-store' });
  if (!response.ok) {
    throw new Error('The list of keys is not published yet. Try again in a little while.');
  }
  return response.json();
}

// Returns exactly what was uploaded, so the screen can show it.
export async function sendNote(token, to, note, frozen) {
  const sealed = crypto.sealNote(note, crypto.fromBytea(to.public_key),
    frozen[to.member_id] && crypto.fromBytea(frozen[to.member_id]));
  const ciphertext = crypto.toBytea(sealed);
  await request(token, 'rest/v1/rpc/send_note', { recipient_id: to.id, ciphertext });
  return ciphertext;
}

// One is picked at random as the placeholder in each empty note.
const STARTERS = [
  'Thank you for…',
  'I never told you, but…',
  'I still remember when…',
  'What I admire about you is…',
  'You made class better by…',
  'I hope you…',
  'Write something only you could say.',
];
const MAX_LENGTH = 600;

// The "How it works" box. Keep in step with what the screen really does.
export const WRITING_RULES = [
  `Up to ${MAX_LENGTH} characters. Emoji and any language work, though some emoji count as two or more.`,
  'Plain text only: no pictures or formatting, and links cannot be tapped.',
  'One note to each person. You see it once more before it goes, and then it cannot be changed or taken back.',
  'Anonymous unless you slide to sign with your own name.',
  'Your division is in the list. Type three letters of a name to search the others.',
  'Unsent drafts are lost if you close or reload this page.',
  'If they pin your note, everyone can read it on the board, with your signature if you signed.',
  'Writing closes on 31 December at 09:00 IST.',
];

function rulesDialog() {
  const dialog = h('dialog', { className: 'rules', ariaLabel: 'How writing works' },
    h('h2', { textContent: 'How writing works' }),
    h('ul', {}, ...WRITING_RULES.map((rule) => h('li', { textContent: rule }))),
    h('div', { className: 'row' }, button('Got it', () => dialog.close())));
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  return dialog;
}
// Nobody sees how much anyone else has written, so the only words here are for you.
const CHEERS = { 1: 'First one sent. The hardest one is done.' };

export function nudge(count, total) {
  if (total && count >= total) return 'You have written to everyone. That is rare.';
  return count ? 'Keep going. Everyone is glad to get one.' : 'Two minutes per note is plenty.';
}

export async function showWriting(token, root, myId) {
  const [people, sent, frozen] = await Promise.all([
    request(token, 'rest/v1/users?select=id,member_id,display_name,roll_number,public_key&public_key=not.is.null'),
    request(token, 'rest/v1/sent?select=recipient_ids'),
    frozenKeys(),
  ]);
  const me = people.find((p) => p.id === myId);
  const classmates = people.filter((p) => p.id !== myId).sort(byRoll);
  const written = new Set(sent[0]?.recipient_ids);
  const drafts = new Map(); // in memory only: a reload loses them, on purpose
  // The browser asks before a reload or close throws a draft away. app.js turns
  // this off for signing out.
  window.onbeforeunload = (event) => { if (drafts.size) event.preventDefault(); };
  const starters = new Map(); // each person's placeholder, so it does not change on return
  let current = null; // whose card is open

  // Progress is about your own division. Notes to other divisions are written
  // too (written.size) but do not count towards "everyone in class".
  const ownWritten = () => classmates.filter((p) => written.has(p.id)).length;

  // The code of the key in keys.json: the one a note is really sealed to. It
  // also tells apart two classmates with the same name.
  const codeFor = (p) => (frozen[p.member_id]
    ? crypto.keyCode(crypto.fromBytea(frozen[p.member_id])) : 'not published');

  const order = () => startAfter(classmates.filter((p) => !written.has(p.id)), me?.roll_number ?? '');

  // ---- The list ----------------------------------------------------------
  const search = h('input', { type: 'search', placeholder: 'Search any division', ariaLabel: 'Find someone by name or roll number' });
  const own = h('ul', { className: 'roster' });
  const others = h('ul', { className: 'roster' });
  const othersProblem = h('p', { role: 'alert' });
  const count = h('span', { className: 'progress-count' });
  const bar = h('progress', { max: Math.max(classmates.length, 1), ariaLabel: 'Notes written' });

  const matching = () => {
    const query = search.value.trim().toLowerCase();
    return classmates.filter((p) => p.display_name.toLowerCase().includes(query) || p.roll_number.includes(query));
  };

  function row(p) {
    const done = written.has(p.id);
    const line = h('button', { type: 'button', className: 'person', disabled: done, onclick: () => show(p, { edit: true }) },
      h('span', { className: 'person-name', textContent: p.display_name }),
      h('span', { className: 'person-roll' }, done && tick(), done ? ' written' : rollLabel(p)));
    if (p.id === current?.id) line.setAttribute('aria-current', 'true');
    return h('li', {}, line);
  }

  function refresh() {
    count.textContent = `${ownWritten()} of ${classmates.length} written`;
    bar.value = ownWritten();
    own.replaceChildren(...matching().map(row));
    findOthers.hidden = search.value.trim().length < 3;
    own.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }

  // Friends in other divisions. Only a press sends the typed name to the
  // database: filtering your own list must not tell it who you look up.
  const findOthers = button('Search other divisions', attempt(othersProblem, async () => {
    const found = await request(token, 'rest/v1/rpc/find_classmate', { q: search.value.trim() });
    others.replaceChildren(...(found.length ? found.map(row)
      : [h('li', { className: 'small', textContent: 'Nobody found in other divisions.' })]));
  }), true);
  search.oninput = () => { others.replaceChildren(); othersProblem.textContent = ''; refresh(); };
  search.onkeydown = (event) => {
    const list = matching().filter((p) => !written.has(p.id));
    if (event.key === 'Enter') {
      if (list.length) show(list.find((p) => p.id === current?.id) ?? list[0], { edit: true });
      else if (!findOthers.hidden) findOthers.click();
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (!list.length) return;
    const at = list.findIndex((p) => p.id === current?.id);
    const by = event.key === 'ArrowDown' ? 1 : -1;
    show(list[at < 0 ? 0 : step(at, list.length, by)], { focus: false });
  };

  // ---- The card ----------------------------------------------------------
  const card = h('div', { className: 'deck-stage' });
  const said = h('p', { className: 'flash' });
  said.setAttribute('role', 'status');

  function move(way, options) {
    const list = order();
    if (!list.length) return;
    const at = list.findIndex((p) => p.id === current?.id);
    const by = way === 'next' ? 1 : -1;
    // Someone from another division is not in the list: start at either end.
    show(list[at < 0 ? (by > 0 ? 0 : list.length - 1) : step(at, list.length, by)], { way, ...options });
  }

  // way: which side the card slides in from. edit: put the cursor in the text
  // even if there is a draft. focus: false leaves the keyboard where it is.
  function show(p, { way, edit = false, focus = true } = {}) {
    const typing = document.activeElement?.matches('.compose textarea'); // a swipe keeps the keyboard up
    current = p ?? null;
    layout.close();
    refresh();
    said.replaceChildren();
    if (!p) {
      card.replaceChildren(h('div', { className: 'card all-done' },
        h('h3', { textContent: 'All done.' }),
        h('p', { textContent: 'Notes unlock on 31 December at 11:45 IST.' })));
      return;
    }
    const drawn = buildCard(p);
    if (way) drawn.classList.add(`from-${way}`);
    card.replaceChildren(drawn);
    if (!focus || (isTouch() && !typing)) return;
    // With a draft, the card gets the focus so the arrows keep moving between people.
    const text = drawn.querySelector('textarea');
    (edit || typing || !text.value ? text : drawn).focus({ preventScroll: true });
  }

  function starterFor(p) {
    if (!starters.has(p.id)) starters.set(p.id, STARTERS[Math.floor(Math.random() * STARTERS.length)]);
    return starters.get(p.id);
  }

  function buildCard(p) {
    const draft = drafts.get(p.id) ?? { text: '', signed: false };
    const text = h('textarea', { maxLength: MAX_LENGTH, ariaLabel: `Your note to ${p.display_name}`, placeholder: starterFor(p), value: draft.text });
    // Signing is a slider so it cannot happen by accident, and it signs only
    // with the name on your own account, never a name you make up. It lives in
    // the sealed note, so it is not stored anywhere readable.
    const myName = me?.display_name ?? '';
    let signed = draft.signed;
    const slider = h('input', { type: 'range', min: 0, max: 100, step: 1, className: 'sign-slider',
      ariaLabel: `Slide all the way right to sign this note as ${myName}. Left means anonymous.` });
    const signLabel = h('span', { className: 'small' });
    const signRow = h('label', { className: 'sign-row', hidden: !myName }, slider, signLabel);
    const showSigned = () => {
      slider.value = signed ? 100 : 0;
      signRow.classList.toggle('signed', signed);
      signLabel.textContent = signed ? `Signed as ${myName}. Slide back to undo.` : `Anonymous. Slide to sign as ${myName}.`;
    };
    // Only letting go at the far end signs; anywhere else snaps back to anonymous.
    const sign = () => { signed = Number(slider.value) === 100; showSigned(); changed(); };
    slider.onchange = sign;
    // From the keyboard it takes four arrow presses to reach the end, so one
    // stray arrow never signs. Leaving it part way snaps back.
    slider.onkeydown = (event) => {
      const by = { ArrowRight: 25, ArrowUp: 25, ArrowLeft: -25, ArrowDown: -25 }[event.key];
      if (!by || event.altKey) return;
      event.preventDefault();
      slider.value = Number(slider.value) + by;
      if (signed || Number(slider.value) === 100) sign();
    };
    slider.onblur = showSigned;
    showSigned();
    const length = h('p', { className: 'small counter' });
    const problem = h('p', { role: 'alert' });

    const changed = () => {
      problem.textContent = '';
      if (text.value || signed) drafts.set(p.id, { text: text.value, signed });
      else drafts.delete(p.id);
      length.textContent = text.value.length > MAX_LENGTH - 100 ? `${MAX_LENGTH - text.value.length} characters left` : '';
    };
    text.oninput = changed;
    changed();

    const head = h('div', { className: 'compose-head' },
      h('h3', { textContent: p.display_name }),
      h('p', { className: 'small' }, `${rollLabel(p)} · `,
        tip(`Key code ${codeFor(p)}`, `Three words made from the key this note is sealed with. Ask ${p.display_name} to read out the code they wrote down at signup. If it matches, nobody swapped their key.`)));

    const hint = h('p', { className: 'small keys-only', textContent: 'Ctrl+Enter to preview, again to send' });
    const edit = h('div', { className: 'compose-edit' }, text, length, hint, signRow);
    const review = h('div', { className: 'compose-edit', hidden: true });
    const editing = h('div', { className: 'bar' });
    const confirming = h('div', { className: 'bar', hidden: true });

    const finish = async () => {
      const stored = await sendNote(token, p, { text: text.value.trim(), signedAs: signed && myName }, frozen);
      // Step on from this person's place before they leave the list.
      const list = order();
      const next = list.length > 1 ? list[step(list.findIndex((q) => q.id === p.id), list.length, 1)] : list[0];
      written.add(p.id);
      drafts.delete(p.id);
      others.replaceChildren();
      show(next && !written.has(next.id) ? next : order()[0], { way: 'next' });
      said.replaceChildren(tick(), ` Sent to ${p.display_name}. ${CHEERS[written.size] ?? nudge(ownWritten(), classmates.length)} `,
        tip('See what we stored', 'This is all that left your browser, with the ID of the person it is for. Only their passphrase opens it. No sender, date or time is stored with it.', `${stored.slice(2, 170)}…`));
    };
    const sendNow = button('Send for good', attempt(problem, async () => {
      sendNow.disabled = true;
      try { await finish(); } finally { sendNow.disabled = false; }
    }));
    const toEdit = () => {
      review.hidden = confirming.hidden = true;
      edit.hidden = editing.hidden = false;
      text.focus();
    };
    // A note is final, so it is always shown once more before it goes.
    const toReview = () => {
      review.replaceChildren(
        h('p', { className: 'note note-preview', textContent: text.value.trim() }),
        h('p', { className: 'small' }, signed ? `Signed: ${myName}. ` : 'Not signed. ',
          'It cannot be changed or taken back.'));
      edit.hidden = editing.hidden = true;
      review.hidden = confirming.hidden = false;
      sendNow.focus();
    };
    const send = button('Send', () => {
      problem.textContent = text.value.trim() ? '' : 'Write something first.';
      if (text.value.trim()) toReview();
    });
    editing.append(arrow('‹', 'Previous person', () => move('prev')), send, arrow('›', 'Next person', () => move('next')));
    const toEditButton = button('Edit', toEdit, true);
    confirming.append(toEditButton, sendNow);

    const el = h('div', { className: 'card compose', role: 'group', ariaLabel: `Note to ${p.display_name}`, tabIndex: -1 },
      head, edit, review, problem, editing, confirming);
    el.addEventListener('keydown', (event) => {
      const way = { ArrowRight: 'next', ArrowLeft: 'prev', ArrowDown: 'next', ArrowUp: 'prev' }[event.key];
      const sideways = event.key === 'ArrowRight' || event.key === 'ArrowLeft';
      // Arrows in an empty note have no text to move through, so they change
      // person. Alt + arrow always does.
      if (way && ((event.altKey && sideways) || (event.target === text && !text.value && !event.shiftKey))) {
        event.preventDefault();
        move(way);
      } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !editing.hidden) {
        event.preventDefault();
        send.click();
      } else if (event.key === 'Enter' && !confirming.hidden && !event.repeat
          && (event.ctrlKey || event.metaKey || event.target !== toEditButton)) {
        // On the last look, Enter or Ctrl+Enter sends. A disabled button (a
        // send already under way) ignores click(), so this cannot send twice.
        event.preventDefault();
        sendNow.click();
      } else if (event.key === 'Escape') {
        if (!confirming.hidden) toEdit(); else el.focus();
      }
    });
    return el;
  }

  const layout = split('Search', [search,
    h('div', { className: 'scroller' }, own, findOthers, othersProblem, others)],
  h('div', { className: 'deck' }, card, said));
  const rules = rulesDialog();
  root.replaceChildren(
    rules,
    h('div', { className: 'progress' }, layout.toggle, count, bar,
      Object.assign(button('How it works', () => rules.showModal(), true), { className: 'quiet how' }),
      h('span', { className: 'small', textContent: 'Closes 31 Dec, 09:00 IST' })),
    layout.root);

  attachSwipe(card, move);
  shortcuts(layout.root, {
    ArrowRight: () => move('next'), ArrowDown: () => move('next'),
    ArrowLeft: () => move('prev'), ArrowUp: () => move('prev'),
    Enter: () => card.querySelector('textarea')?.focus(),
    '/': () => search.focus(),
  });
  show(order()[0]);
}
