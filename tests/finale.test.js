// The end-of-round screen and the FAQ page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { wordCount, FEEDBACK_WORDS } from '../web/finale.js';

const web = (file) => readFileSync(new URL(`../web/${file}`, import.meta.url), 'utf8');

test('feedback words are counted like the database counts them', () => {
  assert.equal(FEEDBACK_WORDS, 30);
  assert.equal(wordCount('  one   two\nthree '), 3);
  assert.equal(wordCount('   '), 0);
});

test('the FAQ page is static: no connections, no scripts but the theme switch', () => {
  const page = web('faq.html');
  assert.match(page, /default-src 'none'/);
  assert.doesNotMatch(page, /connect-src/);
  assert.deepEqual([...page.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]), ['theme.js']);
  assert.doesNotMatch(page, /https?:\/\/(?!github\.com\/|www\.instagram\.com\/unsaid\.notesnu\/)/); // links to click: code, Instagram
});

test('the landing page links to the FAQ page and says who sees reports', () => {
  const page = web('index.html');
  assert.match(page, /href="faq\.html"/);
  assert.match(page, /the team can see who reported what/);
  assert.match(web('faq.html'), /the team can see who reported what/);
});

test('every page has the same top bar: Home, then screens, and Questions beside it', () => {
  assert.match(web('index.html'), /<nav id="nav"[^>]*>[\s\S]*<a href="faq\.html">Questions<\/a>/);
  assert.match(web('faq.html'), /<nav id="nav"[^>]*>\s*<a href=".\/#home">Home<\/a>/);
  assert.doesNotMatch(web('index.html'), /<span><a href="faq\.html">/); // no second Questions link in the foot
});

test('the feedback wall is drawn as text, in the order received, with no time or author', () => {
  const code = web('finale.js').replace(/\/\/.*$/gm, ''); // comments may say what is absent
  assert.doesNotMatch(code, /innerHTML|\.sort\(|\.reverse\(|Date|created|author/);
  assert.match(code, /rpc\/report_feedback/);
  assert.match(code, /rpc\/submit_feedback/);
  assert.match(code, /list\.map\(/); // the list as the database returns it (random)
  assert.match(web('index.html'), /<link rel="stylesheet" href="feedback\.css">/);
});

test('the feedback screen honours reduced motion and the class-wide totals only', () => {
  assert.match(web('finale.js'), /prefers-reduced-motion: reduce/);
  assert.match(web('feedback.css'), /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(web('finale.js').replace(/\/\/.*$/gm, ''), /write_counts|received/);
});
