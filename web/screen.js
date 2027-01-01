// The pieces every screen is built from. Nothing here makes a request.
import { h, button, arrow } from './dom.js';
import { attachSwipe } from './deck.js';

// While someone types, arrows and letters belong to their text.
export const isTyping = (el) => Boolean(el?.matches?.(
  'textarea, select, input:not([type=checkbox]):not([type=radio]):not([type=file])'));

// True on phones, where focusing a text box throws up the keyboard.
export const isTouch = () => matchMedia('(pointer: coarse)').matches;

// Shortcuts that work anywhere on the page while `root` is on screen, such as
// { ArrowRight: next, '/': search }. They stop once `root` is gone.
export function shortcuts(root, actions) {
  let seen = false;
  const onKey = (event) => {
    if (root.isConnected) seen = true;
    else if (seen) return document.removeEventListener('keydown', onKey);
    const action = actions[event.key];
    if (!action || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (isTyping(event.target) || !root.getClientRects().length) return;
    if (event.key === 'Enter' && event.target.closest('button, a, summary, input')) return;
    event.preventDefault();
    action();
  };
  document.addEventListener('keydown', onKey);
}

// When the tabs are wider than the bar they scroll sideways; a fade on the
// cut edge says there is more, so no tab looks cut off by accident. Returns a
// function that draws the fades again.
export function fadeEdges(bar) {
  const fades = () => {
    const room = bar.scrollWidth - bar.clientWidth;
    bar.classList.toggle('more-left', bar.scrollLeft > 2);
    bar.classList.toggle('more-right', room - bar.scrollLeft > 2);
  };
  bar.addEventListener('scroll', fades, { passive: true });
  new ResizeObserver(fades).observe(bar);
  return fades;
}

// Turns a bar of buttons into tabs. `anywhere`: the arrows change tab from
// anywhere on the page. `numbers`: so do the number keys (the top bar turns
// this off, so it does not fight the tabs below it).
export function tabs(bar, { anywhere = false, numbers = true, onShow = () => {} } = {}) {
  const all = [];
  let at = 0;
  bar.setAttribute('role', 'tablist');

  const show = (to, focus) => {
    at = (to + all.length) % all.length;
    all.forEach(({ tab, panel }, i) => {
      tab.setAttribute('aria-selected', String(i === at));
      tab.tabIndex = i === at ? 0 : -1;
      panel.hidden = i !== at;
    });
    if (focus) all[at].tab.focus();
    onShow(at);
  };
  // A tab with no button in the bar (the thank-you screen) is skipped.
  const next = (by) => {
    let to = at;
    do to = (to + by + all.length) % all.length; while (all[to].tab.hidden && to !== at);
    return to;
  };
  const move = (by) => show(next(by), bar.contains(document.activeElement));
  const keys = anywhere ? { ArrowLeft: () => move(-1), ArrowRight: () => move(1) } : {};

  // `place`: an index to insert at (the tab must already be in the bar there).
  // Without it the tab goes last.
  const add = (tab, panel, place = all.length) => {
    all.splice(place, 0, { tab, panel });
    if (place <= at && all.length > 1) at++; // the tab on show moved along
    const index = place;
    tab.setAttribute('role', 'tab');
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-label', tab.textContent);
    tab.onclick = () => show(all.findIndex((entry) => entry.tab === tab));
    if (numbers) keys[String(index + 1)] = () => show(index);
    show(at);
  };
  bar.addEventListener('keydown', (event) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by || event.altKey) return;
    event.preventDefault(); // so a card view below does not move as well
    show(next(by), true);
  });
  shortcuts(bar, keys);
  return { add, show, count: () => all.length };
}

// One item at a time. `items()` is read afresh on every draw. It shows no
// position or total: for notes that would be a received count (rule 6).
export function flip(items, draw, { extra = [], onShow = () => {} } = {}) {
  let at = 0;
  const card = h('div', { className: 'flip-card' });
  const show = (to = at, way) => {
    const list = items();
    at = Math.max(0, Math.min(to, list.length - 1));
    const item = list[at];
    back.disabled = at === 0;
    on.disabled = at >= list.length - 1;
    const drawn = item ? draw(item) : '';
    if (way && item) drawn.classList.add(`from-${way}`);
    card.replaceChildren(drawn);
    card.scrollTop = 0;
    onShow(item);
  };
  const move = (way) => {
    const to = at + (way === 'next' ? 1 : -1);
    if (to >= 0 && to < items().length) show(to, way);
  };
  const back = arrow('‹', 'Back', () => move('prev'));
  const on = arrow('›', 'Next', () => move('next'));
  attachSwipe(card, move);

  const root = h('div', { className: 'flip' }, card, h('div', { className: 'bar' }, back, ...extra, on));
  shortcuts(root, {
    ArrowLeft: () => move('prev'),
    ArrowRight: () => move('next'),
    ArrowUp: () => card.scrollBy({ top: -80 }),
    ArrowDown: () => card.scrollBy({ top: 80 }),
  });
  return { root, show };
}

// A list beside a card. On a phone the list is tucked behind a button.
export function split(label, side, main) {
  const root = h('div', { className: 'split' }, h('div', { className: 'side' }, ...side), main);
  const close = () => { root.classList.remove('list-open'); toggle.textContent = label; };
  const toggle = button(label, () => {
    toggle.textContent = root.classList.toggle('list-open') ? 'Close' : label;
  }, true);
  toggle.classList.add('list-toggle');
  return { root, toggle, close };
}
