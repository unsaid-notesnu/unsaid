// Pop-ups: the detail behind a word, shown only when asked for. Anything with
// data-tip="..." opens one on hover, on keyboard focus, or with a tap. Esc, a
// click elsewhere or an arrow key closes it. An optional data-stored="..."
// adds an "In our database" line, so people can see what is really kept.
// Text only, never HTML. A limit on privacy must never be only in a pop-up.
import { h } from './dom.js';

export function tip(label, text, stored) {
  const word = h('button', { type: 'button', className: 'tip', textContent: label });
  return explain(word, text, stored);
}

export function explain(el, text, stored) {
  el.dataset.tip = text;
  if (stored) el.dataset.stored = stored;
  return el;
}

export function place(word, box, screen, gap = 8) {
  const left = Math.max(gap, Math.min(word.left, screen.width - box.width - gap));
  const below = word.bottom + gap;
  const fits = below + box.height + gap <= screen.height;
  return { left, top: fits ? below : Math.max(gap, word.top - gap - box.height) };
}

function start() {
  const box = h('div', { id: 'tip-box', className: 'tip-box', hidden: true });
  box.setAttribute('role', 'status'); // read out when it opens
  document.body.append(box);
  let owner = null; // the word whose pop-up is open
  let pinned = false; // opened by a click, so it stays until closed
  let waiting;

  const close = () => { clearTimeout(waiting); owner = null; pinned = false; box.hidden = true; };
  const open = (word) => {
    clearTimeout(waiting);
    if (owner === word || !word.isConnected) return;
    owner = word;
    pinned = false;
    box.replaceChildren(h('p', { textContent: word.dataset.tip }),
      word.dataset.stored ? h('p', { className: 'tip-stored' },
        h('b', { textContent: 'In our database' }), h('span', { textContent: word.dataset.stored })) : '');
    box.hidden = false;
    const at = place(word.getBoundingClientRect(), box.getBoundingClientRect(),
      { width: document.documentElement.clientWidth, height: innerHeight });
    box.style.left = `${at.left}px`;
    box.style.top = `${at.top}px`;
  };
  const wordAt = (target) => target.closest?.('[data-tip]');

  document.addEventListener('pointerover', (event) => {
    if (event.pointerType !== 'mouse') return;
    const word = wordAt(event.target);
    clearTimeout(waiting);
    if (word) waiting = setTimeout(open, 120, word);
    // A short wait, so the mouse can travel from the word onto the box.
    else if (owner && !pinned && !box.contains(event.target)) waiting = setTimeout(close, 200);
  });
  document.addEventListener('focusin', (event) => {
    const word = wordAt(event.target);
    if (word?.matches(':focus-visible')) open(word);
    else if (!pinned && !box.contains(event.target)) close();
  });
  document.addEventListener('click', (event) => {
    const word = event.target.closest?.('.tip');
    if (!word) { if (!box.contains(event.target)) close(); return; }
    if (owner === word && pinned) return close();
    open(word);
    pinned = true;
  });
  // First in line, so Esc closes the pop-up before anything behind it.
  document.addEventListener('keydown', (event) => {
    if (!owner) return;
    if (event.key === 'Escape') event.stopPropagation();
    if (event.key === 'Escape' || event.key.startsWith('Arrow')) close();
  }, true);
  document.addEventListener('input', close); // typing is the next thing, not reading
  addEventListener('resize', close);
  document.addEventListener('scroll', (event) => { if (event.target !== box) close(); }, true);
}

if (globalThis.document?.body) start();
