// The PDF download is built in the browser from notes it has opened, with no
// library. This checks the file structure; the drawing needs a real browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPdf, pdfPlan } from '../web/pdf.js';
import { wrap, packNotes } from '../web/notelayout.js';

test('buildPdf makes one page per image with a correct cross-reference table', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
  const bytes = buildPdf([1, 2, 3].map(() => ({ jpeg, width: 10, height: 20 })));
  const text = Buffer.from(bytes).toString('latin1');
  assert.match(text, /^%PDF-1\.4/);
  assert.match(text, /\/Count 3/);
  const table = text.slice(text.lastIndexOf('\nxref\n') + 1);
  const offsets = [...table.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
  assert.equal(offsets.length, 9 + 2);
  offsets.forEach((at, i) => assert.ok(text.startsWith(`${i + 1} 0 obj`, at), `object ${i + 1}`));
  assert.equal(Number(table.match(/startxref\n(\d+)/)[1]), text.lastIndexOf('\nxref\n') + 1);
});

test('the PDF is made in the browser and never uploaded', () => {
  const source = readFileSync(new URL('../web/pdf.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /fetch\(|XMLHttpRequest|sendBeacon|request\(/);
});

// A made-up monospace: every character is 0.6 of the text size wide.
const mono = (text, size) => [...text].length * size * 0.6;
const long = 'kind words that go on '.repeat(90).trim();

test('wrapping keeps every word and line break, and never splits an emoji', () => {
  const lines = wrap('one two\n\nthree ' + 'x'.repeat(40), 100, 20, mono);
  assert.ok(lines.every((l) => mono(l, 20) <= 100));
  assert.equal(lines.join('').replace(/\s/g, ''), 'onetwothree' + 'x'.repeat(40));
  assert.ok(lines.includes(''));
  const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
  assert.ok(wrap(family.repeat(5), 100, 20, mono).every((l) => l.split(family).join('') === ''));
});

test('a note taller than a column is continued, with every line kept', () => {
  const lines = Array.from({ length: 200 }, (_, i) => String(i));
  const box = { columns: 2, width: 1000, top: 0, bottom: 400, line: 10, pad: 0, gap: 10, split: true };
  const seen = [];
  let rest = [{ lines }];
  while (rest.length) {
    const page = packNotes(rest, box);
    assert.ok(page.placed.length && page.placed.every((c) => c.y + c.h <= 400));
    seen.push(...page.placed.flatMap((c) => c.lines));
    rest = page.rest;
  }
  assert.deepEqual(seen, lines);
});

test('the PDF uses one text size, adds pages and cuts nothing', () => {
  const few = pdfPlan({ headerBottom: 600, pinned: ['hello', 'there'], notes: Array(10).fill('a note') }, mono);
  assert.equal(few.size, 26);
  assert.ok(few.pages.length <= 3);
  const notes = [...Array(20).fill(long), 'x\n'.repeat(1500)];
  const many = pdfPlan({ headerBottom: 600, pinned: [long, long, long, long, long], notes }, mono);
  assert.equal(many.size, 20);
  assert.ok(many.pages.length > 3);
  const cards = many.pages.flatMap((p) => p.cards);
  assert.ok(cards.every((c) => c.y >= 200 && c.y + c.h <= 1754 - 90));
  const inner = cards[0].w - 2 * 28;
  const drawn = cards.reduce((n, c) => n + c.lines.length, 0);
  const wanted = [...Array(5).fill(long), ...notes].reduce((n, text) => n + wrap(text, inner, 20, mono).length, 0);
  assert.equal(drawn, wanted);
  // The biggest note starts top left, and its continuation follows to the right.
  const tall = pdfPlan({ headerBottom: 600, pinned: ['short', long.repeat(2)], notes: [] }, mono).pages[0].cards;
  assert.deepEqual(tall.map((c) => [c.colour, c.x > 100, Boolean(c.continued)]).slice(0, 2), [[1, false, false], [1, true, true]]);
});
