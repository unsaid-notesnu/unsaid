// My page: the photo crop maths and the PDF options. Drawing
// needs a real browser; these check the numbers and that nothing is uploaded.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cropRect, outputSize, FRAMES, MAX_SIDE } from '../web/crop.js';
import { notesForPdf } from '../web/pdf.js';
import { STORY_W, STORY_H } from '../web/story.js';

const source = (name) => readFileSync(new URL(`../web/${name}`, import.meta.url), 'utf8');

const TALL = 4 / 5; // the maths holds for any shape; the site only uses square

test('the crop frame stays inside the picture and zoom narrows it', () => {
  const full = cropRect(4000, 3000, TALL, 1, 0, 0);
  assert.equal(full.sh, 3000); // the frame just covers the shorter side
  assert.equal(full.sx, 0);
  assert.equal(full.sy, 0);
  const zoomed = cropRect(4000, 3000, TALL, 2, 99999, 99999);
  assert.equal(zoomed.sh, 1500);
  assert.equal(zoomed.sx + zoomed.sw, 4000); // clamped to the right edge
  assert.equal(zoomed.sy + zoomed.sh, 3000);
  assert.equal(cropRect(100, 100, 1, 0.1, 50, 50).sw, 100); // never zooms out
});

test('a cropped photo is at most 400 pixels on the longer side, never enlarged', () => {
  const big = outputSize(cropRect(4000, 3000, TALL, 1, 2000, 1500), TALL);
  assert.deepEqual(big, { width: 320, height: 400 });
  const square = outputSize(cropRect(4000, 3000, FRAMES.square, 1, 2000, 1500), FRAMES.square);
  assert.deepEqual(square, { width: MAX_SIDE, height: MAX_SIDE });
  const small = outputSize(cropRect(100, 100, FRAMES.square, 1, 50, 50), FRAMES.square);
  assert.deepEqual(small, { width: 100, height: 100 });
});

test('cropping happens in the browser only', () => {
  assert.doesNotMatch(source('crop.js'), /fetch\(|XMLHttpRequest|sendBeacon|request\(|innerHTML/);
});

test('the page picture is 1080x1920 and is made in the browser only', () => {
  assert.equal(STORY_W, 1080);
  assert.equal(STORY_H, 1920);
  assert.doesNotMatch(source('story.js'), /fetch\(|XMLHttpRequest|sendBeacon|request\(|innerHTML/);
  assert.match(source('story.js'), /image\/png/);
});

test('the PDF holds every note except hidden ones', () => {
  const notes = [{ text: 'a' }, { text: 'b', hidden: true }, { text: 'c' }];
  assert.deepEqual(notesForPdf(notes).map((n) => n.text), ['a', 'c']);
  assert.equal(notesForPdf(notes, true).length, 3); // ticked: the hidden ones too
  assert.deepEqual(Object.keys(FRAMES), ['square']); // photos are always square
});

test('the page editor defaults to shown, and pins by button', () => {
  const page = source('page.js');
  assert.match(page, /page\.published \?\? true/);
  assert.match(page, /ariaPressed/);
  assert.match(page, /!chosen\.has\(c\.note\) && !c\.note\.hidden/); // hidden notes are not offered
  assert.match(page, /save-page with-icon'.*\n\s+finishCrop\?\.\(\);/); // Save keeps a photo still being cropped
});
