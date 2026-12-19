// Shared parts of the two board views: the page card, the stand-in for a
// missing photo, and the modal that opens one person's page.
// Every value from the database is set as text, never as HTML (rule 9).
import { h, iconButton } from '../dom.js';
import { photoElement } from '../page.js';

// A card is what the views draw. board.js builds them from the database rows:
//   { id, name, division, quote, photo, notes: [{ text, item }], photoItem, quoteItem }
// `item` is the id a report names; it is only used when the member may report.

// A stable colour per person, so a missing photo is still recognisable.
export function hueOf(text) {
  let n = 0;
  for (const ch of text) n = (n * 31 + ch.codePointAt(0)) % 360;
  return n;
}

// A stable number between 0 and 1 for a text and a salt. The cork wall uses
// it for each card's tilt and jitter, so the wall looks the same every visit.
export function unit(text, salt) {
  let n = 2166136261 ^ salt;
  for (const ch of text) n = Math.imul(n ^ ch.codePointAt(0), 16777619);
  n ^= n >>> 13;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// The photo, or a gradient with the first letter when there is none.
export function face(card, className) {
  const real = photoElement(card.photo);
  if (real) {
    real.classList.add(...className.split(' '));
    return real;
  }
  const hue = hueOf(card.name);
  const blank = h('div', { className: `bv-blank ${className}`, textContent: [...card.name][0]?.toUpperCase() ?? '?' });
  blank.ariaHidden = 'true';
  blank.style.background = `linear-gradient(140deg, hsl(${hue} 65% 72%), hsl(${(hue + 50) % 360} 60% 52%))`;
  return blank;
}

// One real button, so it works with keyboard and screen readers. `full` adds
// the pinned notes (coverflow, where the middle card is large).
export function cardButton(card, onOpen, { full = false } = {}) {
  const button = h('button', { type: 'button', className: 'bv-card', onclick: () => onOpen(card),
    ariaLabel: `${card.name}, division ${card.division}. Open page.` },
  face(card, 'bv-card-photo'),
  h('span', { className: 'bv-card-name', textContent: card.name }),
  h('span', { className: 'bv-card-div', textContent: `Division ${card.division}` }),
  card.quote && h('span', { className: 'bv-card-quote', textContent: card.quote }),
  full && h('span', { className: 'bv-card-notes' },
    ...card.notes.map((n, i) => h('span', { className: `sticky s${i % 5}`, textContent: n.text }))));
  if (full) button.ariaLabel = `${card.name}, division ${card.division}. ${card.notes.map((n) => n.text).join(' ')} Open page.`;
  button.dataset.id = card.id;
  return button;
}

// ---- The modal -------------------------------------------------------------
// openPage(card, { list, report, focusFor, onShow })
//   list()          the cards the arrows move through (the filtered ones)
//   report(card, item)  a Report control, or false when the member may not report
//   focusFor(card)  the element to focus when it closes
//   onShow(card)    lets a view follow along
let modal;
function build() {
  const name = h('h2', { id: 'bv-name' });
  const close = iconButton(['M6 6l12 12', 'M18 6L6 18'], 'Close page');
  const prev = iconButton(['M15 5l-7 7 7 7'], 'Previous page');
  const next = iconButton(['M9 5l7 7-7 7'], 'Next page');
  const where = h('span', { className: 'small', role: 'status' });
  const meta = h('p', { className: 'small bv-meta' });
  const quote = h('div', { className: 'bv-quote' });
  const notes = h('div', { className: 'bv-notes' });
  const pic = h('div', { className: 'bv-pic' });
  const sub = h('h3', { className: 'bv-sub', textContent: 'Pinned notes' });
  const dialog = h('div', { className: 'bv-modal', role: 'dialog', tabIndex: -1, ariaModal: 'true' },
    h('div', { className: 'bv-head' }, name, close),
    h('div', { className: 'bv-body' }, pic, h('div', {}, meta, quote)),
    sub, notes,
    h('div', { className: 'bv-foot' }, prev, where, next),
    h('p', { className: 'small keys-only', textContent: 'Left and right arrows change page. Esc closes.' }));
  dialog.setAttribute('aria-labelledby', 'bv-name');
  const backdrop = h('div', { className: 'bv-backdrop', hidden: true }, dialog);
  document.body.append(backdrop);
  modal = { backdrop, dialog, name, close, prev, next, where, meta, quote, notes, pic, sub };
}

export function openPage(card, opts) {
  if (!modal) build();
  const m = modal;
  const opener = document.activeElement;
  let current = card;
  const report = (item) => opts.report?.(current, item) || '';

  const show = (c) => {
    current = c;
    const all = opts.list();
    const at = Math.max(0, all.findIndex((x) => x.id === c.id));
    m.name.textContent = c.name;
    m.meta.textContent = `Division ${c.division}`;
    m.pic.replaceChildren(face(c, 'bv-photo'), c.photo ? report(c.photoItem) : '');
    m.quote.replaceChildren(...(c.quote ? [h('blockquote', { textContent: c.quote }), report(c.quoteItem)] : []));
    m.sub.hidden = m.notes.hidden = false;
    m.notes.replaceChildren(...(c.notes.length
      ? c.notes.map((n, i) => h('div', { className: 'bv-pinned' },
        h('p', { className: `sticky s${i % 5}`, textContent: n.text }), report(n.item)))
      : [h('p', { className: 'small', textContent: 'No pinned notes.' })]));
    m.where.textContent = `${at + 1} of ${all.length}`;
    m.prev.disabled = m.next.disabled = all.length < 2;
    m.dialog.scrollTop = 0;
    opts.onShow?.(c);
  };
  const step = (by) => {
    const all = opts.list();
    if (all.length < 2) return;
    const at = all.findIndex((x) => x.id === current.id);
    show(all[(at + by + all.length) % all.length]);
  };
  const shut = () => {
    m.backdrop.hidden = true;
    document.body.classList.remove('bv-open');
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('popstate', shut);
    m.backdrop.onclick = m.close.onclick = m.prev.onclick = m.next.onclick = null;
    const back = opts.focusFor?.(current);
    (back?.isConnected ? back : opener)?.focus?.();
  };
  const onKey = (event) => {
    const stop = () => { event.preventDefault(); event.stopPropagation(); };
    if (event.key === 'Escape') { stop(); shut(); }
    else if (event.key === 'ArrowLeft') { stop(); step(-1); }
    else if (event.key === 'ArrowRight') { stop(); step(1); }
    else if (event.key === 'Tab') { // keep focus inside the dialog
      const items = [...m.dialog.querySelectorAll('button:not(:disabled)')];
      const at = items.indexOf(document.activeElement);
      stop();
      items[(at + (event.shiftKey ? -1 : 1) + items.length) % items.length].focus();
    }
  };
  m.close.onclick = shut;
  m.prev.onclick = () => step(-1);
  m.next.onclick = () => step(1);
  m.backdrop.onclick = (event) => { if (event.target === m.backdrop) shut(); };
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('popstate', shut); // Back changes the tab underneath
  document.body.classList.add('bv-open');
  m.backdrop.hidden = false;
  show(card);
  m.close.focus();
}
