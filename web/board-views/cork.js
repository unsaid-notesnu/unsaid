// The cork wall: pages pinned at slight angles, filling the screen.
// The wall is laid out again for whatever is shown, so a search never leaves
// a mostly empty board: few pages become big cards, many become a long wall
// you scroll down. Only the cards near the screen are in the document, so a
// whole class (380) stays fast.
import { h } from '../dom.js';
import { cardButton, unit } from './kit.js';

const FILL = 0.86; // how much of a cell the card fills; the rest is room to wobble
const TALL = 1.6; // card height as a multiple of its width: a square photo, then the words
const MAX_W = 320;

// How the wall is laid out for `count` cards on a screen `width` by `height`
// pixels: the biggest cards that all fit without scrolling, or, for a big
// class, the smallest readable cards in a wall to scroll. Pure, so tested.
export function wallLayout(count, width, height, minW = width < 640 ? 138 : 170) {
  const make = (cols) => {
    const cellW = width / cols;
    const w = Math.min(MAX_W, cellW * FILL);
    const cellH = Math.max(w * TALL, cellW * TALL * FILL) * 1.06;
    return { cols, w, cellW, cellH, rows: Math.ceil(count / cols) };
  };
  const most = Math.max(1, Math.floor(width / (minW / FILL)));
  // A set that fits on one screen may use slightly smaller cards than a long wall would.
  const squeeze = Math.max(1, Math.floor(width / (minW * 0.85 / FILL)));
  for (let cols = 1; cols <= squeeze; cols++) {
    const wall = make(cols);
    if (wall.rows * wall.cellH <= height) {
      wall.cellH = Math.min(height / wall.rows, wall.cellH * 1.3); // spread out rather than leave a gap at the bottom
      return wall;
    }
  }
  return make(most);
}

// Where one card sits: its cell plus a wobble and a tilt that stay the same
// for the same person.
export function spot(card, index, wall) {
  const row = Math.floor(index / wall.cols);
  const col = index % wall.cols;
  const room = (wall.cellW - wall.w) / 2;
  return {
    x: col * wall.cellW + room + (unit(card.id, 1) - 0.5) * room * 0.5,
    y: row * wall.cellH + wall.cellH * 0.04 + unit(card.id, 2) * wall.cellH * 0.04,
    tilt: (unit(card.id, 3) - 0.5) * 8,
  };
}

// The cards in a fixed shuffled order, so the wall is not sorted by name.
const shuffled = (cards) => [...cards].sort((a, b) => unit(a.id, 9) - unit(b.id, 9));

export function corkWall({ open }) {
  const wall = h('div', { className: 'bv-wall' });
  const empty = h('p', { className: 'say', textContent: 'Nobody by that name.', hidden: true });
  const view = h('div', { className: 'bv-view', tabIndex: -1, ariaLabel: 'The wall. Scroll to look around.' }, wall);
  const root = h('div', { className: 'bv-cork' }, view, empty);
  view.setAttribute('role', 'region');

  let cards = [];
  let layout = wallLayout(0, 1, 1);
  const nodes = new Map(); // id -> note, only for cards near the screen
  let queued = false;
  let slide;

  // Draws the cards that are on or just off the screen.
  function render() {
    queued = false;
    const top = view.scrollTop;
    const first = Math.max(0, Math.floor(top / layout.cellH) - 2) * layout.cols;
    const last = Math.min(cards.length, (Math.ceil((top + view.clientHeight) / layout.cellH) + 2) * layout.cols);
    const wanted = new Set();
    for (let i = first; i < last; i++) {
      const card = cards[i];
      wanted.add(card.id);
      let note = nodes.get(card.id);
      if (!note) {
        note = h('div', { className: 'bv-note' }, h('span', { className: 'bv-pin', ariaHidden: 'true' }), cardButton(card, open));
        nodes.set(card.id, note);
        wall.append(note);
      }
      const at = spot(card, i, layout);
      note.style.left = `${at.x}px`;
      note.style.top = `${at.y}px`;
      note.style.setProperty('--tilt', `${at.tilt}deg`);
    }
    for (const [id, note] of nodes) if (!wanted.has(id)) { note.remove(); nodes.delete(id); }
  }
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(render); } };

  // Sizes the wall to the screen and draws it again.
  function resize() {
    if (!view.clientWidth) return;
    layout = wallLayout(cards.length, view.clientWidth, view.clientHeight);
    wall.style.height = `${layout.rows * layout.cellH}px`;
    wall.style.setProperty('--w', `${layout.w}px`);
    wall.style.setProperty('--h', `${layout.w * TALL}px`);
    wall.style.setProperty('--fs', `${Math.max(11, Math.min(19, layout.w / 12.5))}px`);
    render();
  }
  new ResizeObserver(resize).observe(view);
  view.addEventListener('scroll', later, { passive: true });

  // Arrow keys move between cards, even ones not drawn yet.
  const focusAt = (index) => {
    index = Math.max(0, Math.min(cards.length - 1, index));
    const rowTop = Math.floor(index / layout.cols) * layout.cellH;
    if (rowTop < view.scrollTop || rowTop + layout.cellH > view.scrollTop + view.clientHeight) {
      view.scrollTop = rowTop - (view.clientHeight - layout.cellH) / 2;
    }
    render();
    nodes.get(cards[index].id)?.querySelector('button').focus({ preventScroll: true });
  };
  wall.addEventListener('keydown', (event) => {
    const id = event.target.dataset?.id;
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -layout.cols, ArrowDown: layout.cols }[event.key];
    const at = cards.findIndex((card) => card.id === id);
    if (!by || at < 0 || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    event.stopPropagation(); // the tabs above also listen for arrows
    focusAt(at + by);
  });

  return {
    root,
    // The cards to show, in the order the wall places them. Cards that stay
    // slide to their new place.
    show(list) {
      cards = shuffled(list);
      empty.hidden = cards.length > 0;
      view.hidden = cards.length === 0;
      view.scrollTop = 0;
      wall.classList.add('sliding');
      clearTimeout(slide);
      slide = setTimeout(() => wall.classList.remove('sliding'), 500);
      resize();
    },
    resize,
    order: () => cards,
    // The button of a card, drawn if need be (for focus after the modal).
    buttonFor(card) {
      const at = cards.findIndex((c) => c.id === card.id);
      if (at < 0) return null;
      focusAt(at);
      return nodes.get(card.id)?.querySelector('button');
    },
  };
}
