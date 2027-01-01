// Coverflow: the middle page faces you and the rest fan out in 3D.
// Arrow keys, the buttons, the slider, the mouse wheel, a drag or a swipe all
// move along the row. Click the middle page to open it, a side page to bring
// it forward. Only pages near the middle are in the document.
import { h } from '../dom.js';
import { shortcuts } from '../screen.js';
import { cardButton } from './kit.js';

const REACH = 6; // pages drawn each side of the middle

// Where a page sits for its distance `off` from the middle, on a stage
// `width` wide. Pure, so tested.
export function flowSpot(off, width) {
  const step = Math.max(46, Math.min(150, width * 0.12)); // space between side pages
  const gap = Math.max(110, Math.min(340, width * 0.27)); // extra room beside the big middle page
  const far = Math.abs(off);
  const side = Math.sign(off);
  return { x: side * (gap + (far - (far ? 1 : 0)) * step), z: -far * 90, turn: -side * (far ? 58 : 0) };
}

export function coverflow({ open }) {
  const stage = h('div', { className: 'bv-stage', tabIndex: 0, ariaLabel: 'Pages. Left and right arrows move along.' });
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-roledescription', 'carousel');
  const empty = h('p', { className: 'say', textContent: 'Nobody by that name.', hidden: true });
  const slider = h('input', { type: 'range', min: 0, max: 0, value: 0, ariaLabel: 'Move along the pages',
    oninput: () => go(Number(slider.value)) });
  const prev = h('button', { type: 'button', className: 'quiet', textContent: '\u2039', ariaLabel: 'Previous page', onclick: () => go(at - 1) });
  const next = h('button', { type: 'button', className: 'quiet', textContent: '\u203A', ariaLabel: 'Next page', onclick: () => go(at + 1) });
  const where = h('span', { className: 'small', role: 'status' });
  const controls = h('div', { className: 'bv-controls' }, prev, slider, next, where);
  const root = h('div', { className: 'bv-flow' }, stage, empty, controls);

  let cards = [];
  let at = 0;
  const nodes = new Map(); // id -> element, only for pages in reach

  const openCard = (card) => {
    const i = cards.findIndex((c) => c.id === card.id);
    if (i !== at) return go(i); // a side page comes forward first
    open(card);
  };

  function draw() {
    const width = stage.clientWidth;
    if (!width) return;
    // The middle card fills the stage, so the photo, quote and five notes show.
    const tall = Math.max(200, Math.min(660, stage.clientHeight * 0.96));
    stage.style.setProperty('--cf-h', `${tall}px`);
    stage.style.setProperty('--cf-w', `${Math.min(tall * 0.78, width * 0.9)}px`);
    stage.style.setProperty('--fs', `${Math.max(11, Math.min(17, tall / 36))}px`);
    const wanted = new Set();
    for (let off = -REACH; off <= REACH; off++) {
      const card = cards[at + off];
      if (!card) continue;
      wanted.add(card.id);
      let node = nodes.get(card.id);
      if (!node) {
        node = h('div', { className: 'bv-flowcard' }, cardButton(card, openCard, { full: true }));
        nodes.set(card.id, node);
        stage.append(node);
      }
      const a = Math.abs(off);
      const { x, z, turn } = flowSpot(off, width);
      node.dataset.off = off;
      node.classList.toggle('far', a > 4);
      node.style.zIndex = 100 - a;
      node.style.transform = `translate(-50%,-50%) translateX(${x}px) translateZ(${z}px) rotateY(${turn}deg) scale(${off ? 0.68 : 1})`;
      node.querySelector('button').tabIndex = off === 0 ? 0 : -1;
    }
    for (const [id, node] of nodes) if (!wanted.has(id)) { node.remove(); nodes.delete(id); }
    slider.max = Math.max(0, cards.length - 1);
    slider.value = at;
    where.textContent = cards.length ? `${at + 1} of ${cards.length}` : '';
    prev.disabled = at <= 0;
    next.disabled = at >= cards.length - 1;
  }
  function go(i) {
    if (!cards.length) return;
    at = Math.max(0, Math.min(cards.length - 1, i));
    draw();
  }
  new ResizeObserver(draw).observe(stage);

  shortcuts(root, { ArrowLeft: () => go(at - 1), ArrowRight: () => go(at + 1), Home: () => go(0), End: () => go(cards.length - 1) });

  // Drag or swipe: every few pixels moves one page.
  let drag = null;
  let suppress = false;
  stage.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    drag = { x: event.clientX, at, moved: false, id: event.pointerId };
  });
  stage.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 8) { drag.moved = true; stage.setPointerCapture(event.pointerId); stage.classList.add('dragging'); }
    if (drag.moved) go(drag.at - Math.round(dx / 70));
  });
  const end = () => {
    if (drag?.moved) { suppress = true; setTimeout(() => { suppress = false; }, 0); }
    drag = null;
    stage.classList.remove('dragging');
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('click', (event) => { if (suppress) { event.stopPropagation(); event.preventDefault(); } }, true);
  // The page does not scroll, so the wheel moves along the row.
  let wheelAt = 0;
  stage.addEventListener('wheel', (event) => {
    const d = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!d || Date.now() - wheelAt < 120) return;
    event.preventDefault();
    wheelAt = Date.now();
    go(at + Math.sign(d));
  }, { passive: false });

  return {
    root,
    // The cards to show, in the given order. The middle stays on the same
    // person when they are still in the list.
    show(list) {
      const keep = cards[at]?.id;
      cards = list;
      const kept = cards.findIndex((c) => c.id === keep);
      at = kept >= 0 ? kept : Math.floor(cards.length / 2);
      for (const node of nodes.values()) node.remove();
      nodes.clear();
      empty.hidden = cards.length > 0;
      stage.hidden = controls.hidden = cards.length === 0;
      draw();
    },
    resize: draw,
    order: () => cards,
    // Brings a page to the middle and returns its button (for focus after the modal).
    buttonFor(card) {
      const i = cards.findIndex((c) => c.id === card.id);
      if (i < 0) return null;
      go(i);
      return nodes.get(card.id)?.querySelector('button');
    },
    follow(card) { go(cards.findIndex((c) => c.id === card.id)); },
  };
}
