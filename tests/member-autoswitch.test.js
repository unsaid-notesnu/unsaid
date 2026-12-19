// The board auto-switch must not interrupt someone typing their passphrase.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../web/member.js', import.meta.url), 'utf8');

test('board tab opens by itself only if the person has not touched anything', () => {
  assert.match(src, /let touched = false;/);
  for (const type of ['pointerdown', 'keydown', 'focusin']) assert.ok(src.includes(`'${type}'`), type);
  const clicks = src.match(/openAtLoad\(board\.tab\)/g) ?? [];
  assert.equal(clicks.length, 1, 'one auto-switch only');
  assert.match(src, /!touched\) openAtLoad\(board\.tab\)/);
});

test('the passphrase box taking the focus by itself does not count as a touch', () => {
  assert.ok(src.indexOf('touched = false; //') > src.indexOf('showInbox(token, root'));
  const nav = readFileSync(new URL('../web/nav.js', import.meta.url), 'utf8');
  assert.match(nav, /if \(!acted && !settled && !wantHome\) tab\.onclick\(\)/); // nor after a reload
});

test('the browser history holds only the name of a tab', () => {
  const nav = readFileSync(new URL('../web/nav.js', import.meta.url), 'utf8');
  const kept = [...nav.matchAll(/history\.(?:push|replace)State\((.*)\);/g)].map((m) => m[1]);
  assert.deepEqual(kept, ["{ tab: shown }, ''", "{ tab: label }, ''"]);
});

test('search placeholder is short enough for a 400px screen', () => {
  const board = readFileSync(new URL('../web/board.js', import.meta.url), 'utf8');
  assert.match(board, /placeholder: 'Search'/);
});
