// Pop-ups and shortcuts: the helpers, and the rule that a limit on privacy is
// written out on the page, never only inside a pop-up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { place } from '../web/tips.js';
import { isTyping } from '../web/screen.js';

const web = new URL('../web/', import.meta.url);
const read = (f) => readFileSync(new URL(f, web), 'utf8');

test('a pop-up stays on screen: below the word, or above when there is no room', () => {
  const box = { width: 300, height: 100 };
  const screen = { width: 400, height: 600 };
  assert.deepEqual(place({ left: 50, top: 80, bottom: 100 }, box, screen), { left: 50, top: 108 });
  assert.deepEqual(place({ left: 350, top: 560, bottom: 580 }, box, screen), { left: 92, top: 452 });
  assert.equal(place({ left: -5, top: 0, bottom: 590 }, box, screen).top, 8); // never off the top
});

test('shortcuts stay out of the way while someone types', () => {
  const el = (selector) => ({ matches: (list) => list.split(', ').includes(selector) });
  assert.equal(isTyping(el('textarea')), true);
  assert.equal(isTyping(el('button')), false);
  assert.equal(isTyping(null), false);
});

test('pop-ups hold no limits on privacy that the page itself does not state', () => {
  const page = read('index.html');
  const list = page.slice(page.indexOf('<h3>Not protected</h3>'), page.indexOf('</ul>', page.indexOf('<h3>Not protected</h3>')));
  assert.ok(list.split('<li>').length > 6);
  assert.doesNotMatch(list, /data-tip|<details/);
});

test('every file a pop-up names as proof exists', () => {
  const named = [...read('index.html').matchAll(/data-tip="([^"]+)"/g)]
    .flatMap(([, text]) => text.match(/(?:web|tests|supabase)\/[\w/.-]+\.(?:js|sql)/g) ?? []);
  assert.ok(named.length >= 5);
  for (const file of named) assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), file);
});

test('the note view shows no count of received notes (rule 6)', () => {
  const code = read('screen.js');
  const flip = code.slice(code.indexOf('export function flip'), code.indexOf('// A list beside a card'));
  assert.doesNotMatch(flip, /textContent|length\}/);
  // The inbox cards show no "3/12", no pile total and no number at all of notes.
  const inbox = read('inbox.js');
  const cards = inbox.slice(inbox.indexOf('export function carousel'));
  assert.doesNotMatch(cards, /\.length\s*[}+`]|\$\{[^}]*length[^}]*\}/);
  assert.match(cards, /`Note \$\{at \+ 1\}`/); // position only
  assert.doesNotMatch(cards, /<progress|role.{0,6}progressbar|\bof \$\{|\} ?\/ ?\$\{|dots?\b|ticks?\b/i);
  assert.doesNotMatch(cards, /(output|counter|textContent:\s*String\()/);
  assert.match(cards, /h2', \{ textContent: 'Hidden pile' \}/); // the pile has a name, not a number
  for (const file of readdirSync(web).filter((f) => f.endsWith('.js'))) {
    assert.doesNotMatch(read(file), /\$\{notes\.length\}/, file);
  }
});
