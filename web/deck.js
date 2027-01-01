// Ordering and swipe rules for the note deck, kept apart from write.js so they
// can be tested without a browser.

// Roll numbers are compared as text, like config/divisions.json does.
export const byRoll = (a, b) => (a.roll_number < b.roll_number ? -1 : a.roll_number > b.roll_number ? 1 : 0)
  || a.display_name.localeCompare(b.display_name);

export const rollLabel = (person) => person.roll_number.toUpperCase();

// Everyone starts just after themself in roll order, so nobody at the bottom of
// the list is left to last. `sorted` must already be in roll order.
export function startAfter(sorted, myRoll) {
  const at = sorted.findIndex((p) => p.roll_number > myRoll);
  return at <= 0 ? sorted : [...sorted.slice(at), ...sorted.slice(0, at)];
}

export const step = (index, length, direction) => (index + direction + length) % length;

// Is a finger or mouse movement a swipe? Far enough and mostly sideways, or a
// short flick. Dragging left means "next", right means "back".
export function swipeOf(dx, dy, ms) {
  const sideways = Math.abs(dx) > Math.abs(dy) * 1.5;
  const far = Math.abs(dx) >= 70;
  const flick = Math.abs(dx) >= 30 && Math.abs(dx) / Math.max(ms, 1) >= 0.5;
  if (!sideways || !(far || flick)) return null;
  return dx < 0 ? 'next' : 'prev';
}

// Lets `el` be dragged sideways. While dragging it follows the finger through
// the --drag variable; on release `onSwipe('next' | 'prev')` runs if it counts.
export function attachSwipe(el, onSwipe) {
  let start = null;
  const reset = () => { start = null; el.classList.remove('dragging'); el.style.removeProperty('--drag'); };
  el.addEventListener('pointerdown', (event) => {
    // Sliding to sign is not a swipe to another person.
    if (event.target.closest('input[type=range]')) return;
    // A finger that slides off a button does not press it, so it may swipe.
    if (event.pointerType !== 'touch' && event.target.closest('button, a, summary')) return;
    // A mouse drag in the text box selects text. A finger drag does not.
    if (event.pointerType === 'mouse' && event.target.closest('textarea, input')) return;
    start = { x: event.clientX, y: event.clientY, at: event.timeStamp, moved: false };
  });
  el.addEventListener('pointermove', (event) => {
    if (!start) return;
    const dx = event.clientX - start.x;
    if (!start.moved && (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(event.clientY - start.y))) return;
    if (!start.moved) { start.moved = true; el.classList.add('dragging'); el.setPointerCapture?.(event.pointerId); }
    el.style.setProperty('--drag', `${dx}px`);
  });
  el.addEventListener('pointerup', (event) => {
    const gone = start;
    reset();
    if (!gone?.moved) return;
    const which = swipeOf(event.clientX - gone.x, event.clientY - gone.y, event.timeStamp - gone.at);
    if (which) onSwipe(which);
  });
  el.addEventListener('pointercancel', reset);
}
