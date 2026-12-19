// The board: a cork wall and a coverflow, one modal. These tests cover the
// layout maths and the rules every board file must keep (text only, nothing
// stored in the browser, nothing from outside the site).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { wallLayout, spot } from '../web/board-views/cork.js';
import { flowSpot } from '../web/board-views/coverflow.js';
import { unit, hueOf } from '../web/board-views/kit.js';
import { toCards } from '../web/board.js';

const web = (f) => readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8');
const boardFiles = ['board.js', ...readdirSync(new URL('../web/board-views', import.meta.url)).map((f) => `board-views/${f}`)];

test('a few pages become big cards that all fit on the screen', () => {
  const wall = wallLayout(3, 1392, 690);
  assert.ok(wall.rows * wall.cellH <= 690 + 1);
  assert.ok(wall.w >= 250, 'cards grow when there are few');
  assert.equal(wallLayout(1, 1392, 690).rows, 1);
});

test('a whole class becomes a readable wall to scroll, never tiny cards', () => {
  for (const [width, height] of [[1392, 690], [1000, 600], [380, 560]]) {
    const wall = wallLayout(380, width, height);
    assert.ok(wall.w >= (width < 640 ? 150 : 170) - 1, `${width}px wide gives cards ${wall.w}px wide`);
    assert.ok(wall.rows * wall.cols >= 380);
    assert.ok(wall.cols * wall.cellW <= width + 1, 'the wall is never wider than the screen');
  }
});

test('photos on the cork wall and in the page are square, like the upload', () => {
  const css = web('board.css');
  assert.match(css, /\.bv-note \.bv-card-photo \{[^}]*aspect-ratio: 1;/);
  assert.match(css, /\.bv-photo \{[^}]*aspect-ratio: 1;/);
});

test('a card stays in its cell and keeps the same tilt every visit', () => {
  const wall = wallLayout(380, 1392, 690);
  for (let i = 0; i < 380; i++) {
    const a = spot({ id: `person-${i}` }, i, wall);
    assert.deepEqual(a, spot({ id: `person-${i}` }, i, wall));
    assert.ok(a.x >= 0 && a.x + wall.w <= wall.cols * wall.cellW, 'inside the wall sideways');
    assert.ok(Math.abs(a.tilt) <= 4);
  }
});

test('coverflow pages fan out evenly either side of the middle', () => {
  assert.deepEqual(flowSpot(0, 1200), { x: 0, z: -0, turn: -0 });
  const [left, right] = [flowSpot(-3, 1200), flowSpot(3, 1200)];
  assert.equal(left.x, -right.x);
  assert.equal(left.turn, -right.turn);
  assert.ok(flowSpot(2, 1200).x > flowSpot(1, 1200).x);
});

test('the same person always gets the same colour and the same wobble', () => {
  assert.equal(hueOf('Asha'), hueOf('Asha'));
  assert.notEqual(unit('a', 1), unit('a', 2));
  for (let i = 0; i < 50; i++) assert.ok(unit(`p${i}`, 3) >= 0 && unit(`p${i}`, 3) < 1);
});

test('cards pair each page with its own pinned notes and the ids a report needs', () => {
  const cards = toCards(
    [{ user_id: 'u1', display_name: 'Asha', division: 'A', quote: 'hi', photo: null, photo_item: 'ph', quote_item: 'qi' },
      { user_id: 'u2', display_name: 'Bilal', division: 'B', quote: null, photo: null, photo_item: null, quote_item: null }],
    [{ user_id: 'u1', note_id: 'n1', plaintext: 'one' }, { user_id: 'u1', note_id: 'n2', plaintext: 'two' }]);
  assert.deepEqual(cards[0].notes, [{ text: 'one', item: 'n1' }, { text: 'two', item: 'n2' }]);
  assert.deepEqual(cards[1].notes, []);
  assert.equal(cards[0].quoteItem, 'qi');
});

test('board files show everything as text, store nothing and load nothing from outside', () => {
  for (const file of boardFiles) {
    const code = web(file);
    assert.doesNotMatch(code, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, `${file} builds HTML`);
    assert.doesNotMatch(code, /localStorage|sessionStorage|indexedDB|document\.cookie/, `${file} stores something`);
    assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|https?:\/\//, `${file} talks to the network by itself`);
  }
});

test('there is no hover pop-up, and the view styles are linked', () => {
  assert.doesNotMatch(web('board.js'), /pointerenter|yearbook-peek|showPreview/);
  assert.match(web('index.html'), /<link rel="stylesheet" href="board\.css">/);
});

test('the board keeps calm for people who ask for less motion, and has a visible view switch', () => {
  assert.match(web('board.css'), /prefers-reduced-motion: reduce[\s\S]*transition: none/);
  assert.match(web('board.js'), /Cork wall/);
  assert.match(web('board.js'), /Coverflow/);
  assert.match(web('board-views/kit.js'), /Escape[\s\S]*ArrowLeft[\s\S]*ArrowRight[\s\S]*Tab/);
});
