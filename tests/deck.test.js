// The note deck: order, wrap-around, swipe detection, and what the writing
// screen asks the server for. Roll numbers here are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { byRoll, startAfter, step, swipeOf, rollLabel, attachSwipe } from '../web/deck.js';

const person = (roll, name = 'Dummy') => ({ roll_number: roll, display_name: name });

test('classmates sort by roll number, then name', () => {
  const sorted = [person('25bce010'), person('24bce900'), person('25bce002', 'B'), person('25bce002', 'A')].sort(byRoll);
  assert.deepEqual(sorted.map((p) => p.roll_number + p.display_name),
    ['24bce900Dummy', '25bce002A', '25bce002B', '25bce010Dummy']);
  assert.equal(rollLabel(person('25bce002')), '25BCE002');
});

test('the deck starts after you and wraps round', () => {
  const sorted = ['25bce001', '25bce003', '25bce005', '25bce007'].map((r) => person(r));
  const rolls = (list) => list.map((p) => p.roll_number.slice(-1));
  assert.deepEqual(rolls(startAfter(sorted, '25bce004')), ['5', '7', '1', '3']);
  assert.deepEqual(rolls(startAfter(sorted, '25bce000')), ['1', '3', '5', '7']); // nobody before you
  assert.deepEqual(rolls(startAfter(sorted, '25bce009')), ['1', '3', '5', '7']); // you are last
  assert.deepEqual(startAfter([], '25bce001'), []);
});

test('next and back wrap at both ends', () => {
  assert.equal(step(0, 5, -1), 4);
  assert.equal(step(4, 5, 1), 0);
  assert.equal(step(2, 5, 1), 3);
  assert.equal(step(0, 1, 1), 0);
});

test('a swipe is far and sideways, or a quick flick; scrolling is not a swipe', () => {
  assert.equal(swipeOf(-120, 10, 400), 'next');
  assert.equal(swipeOf(120, -10, 400), 'prev');
  assert.equal(swipeOf(-40, 5, 60), 'next');   // short but fast
  assert.equal(swipeOf(-40, 5, 600), null);    // short and slow
  assert.equal(swipeOf(-100, 90, 300), null);  // mostly vertical: the page is scrolling
  assert.equal(swipeOf(5, 200, 300), null);
});

test('the writing screen never asks for the email, and counts only what you wrote', () => {
  const source = readFileSync(new URL('../web/write.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /select=[^'`]*email/);
  assert.match(source, /roll_number/);
  assert.doesNotMatch(source, /rest\/v1\/notes|write_counts/); // rule 6: no received counts
});

test('sliding to sign is not a swipe to another person', () => {
  const on = {};
  const card = { addEventListener: (type, run) => { on[type] = run; }, setPointerCapture() {},
    classList: { add() {}, remove() {} }, style: { setProperty() {}, removeProperty() {} } };
  const swipes = [];
  attachSwipe(card, (way) => swipes.push(way));
  const drag = (matches) => {
    const at = (clientX, timeStamp) => ({ clientX, clientY: 0, timeStamp, pointerType: 'touch',
      target: { closest: (selector) => selector.includes(matches) || null } });
    on.pointerdown(at(0, 0));
    on.pointermove(at(120, 200));
    on.pointerup(at(120, 400));
  };
  drag('input[type=range]');
  assert.deepEqual(swipes, []);
  drag('button'); // a finger sliding off a button, such as the key code
  assert.deepEqual(swipes.splice(0), ['prev']);
  drag('nothing on the list'); // anywhere else on the card
  assert.deepEqual(swipes, ['prev']);
});

test('boxes that scroll by themselves leave a sideways finger to the swipe', () => {
  const css = (file) => readFileSync(new URL(`../web/${file}`, import.meta.url), 'utf8');
  assert.match(css('style.css'), /\.deck-stage textarea \{ touch-action: pan-y; \}/);
  assert.match(css('inbox.css'), /\.paper-body \{[^}]*touch-action: pan-y;/);
});
