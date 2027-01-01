// The theme is safe to edit: every variable the styles use is defined, and
// nothing loads from outside this site. Also the writing screen's helpers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nudge } from '../web/write.js';

const read = (f) => readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8');

test('every CSS variable that is used is defined in theme.css', () => {
  const defined = new Set([...read('theme.css').matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  // The board sets its own sizes from the screen width with setProperty.
  for (const file of ['board-views/cork.js', 'board-views/coverflow.js']) {
    for (const [, name] of read(file).matchAll(/setProperty\('(--[\w-]+)'/g)) defined.add(name);
  }
  for (const file of ['style.css', 'inbox.css', 'feedback.css', 'theme.css', 'board.css']) {
    // A file may also use variables it sets itself (inbox.css sets --card-w).
    const own = new Set([...read(file).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
    for (const [, name] of read(file).matchAll(/var\((--[\w-]+)/g)) {
      assert.ok(defined.has(name) || own.has(name), `${file} uses ${name}, which theme.css does not define`);
    }
  }
});

test('the site opens light, whatever the device prefers', () => {
  for (const file of ['theme.css', 'theme.js']) assert.doesNotMatch(read(file), /prefers-color-scheme/, file);
  assert.match(read('theme.js'), /let choice = savedTheme\(\)/);
  assert.match(read('theme.css'), /:root\[data-theme="dark"\]/); // the switch still works
});

test('styles and pages load nothing from outside the site', () => {
  for (const file of ['theme.css', 'style.css', 'inbox.css', 'feedback.css']) {
    assert.doesNotMatch(read(file), /https?:\/\/|@import/, file);
  }
});

test('the writing screen says the right thing at each point', () => {
  assert.equal(nudge(0, 80), 'Two minutes per note is plenty.');
  assert.equal(nudge(0, 5), 'Two minutes per note is plenty.');
  assert.equal(nudge(7, 80), 'Keep going. Everyone is glad to get one.');
  assert.doesNotMatch(nudge(10, 80), /badge/); // no badges: nobody sees how much anyone wrote
  assert.equal(nudge(60, 80), 'Keep going. Everyone is glad to get one.');
  assert.equal(nudge(80, 80), 'You have written to everyone. That is rare.');
});
