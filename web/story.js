// "Download as a picture": a 1080x1920 picture of your page (photo, quote, pinned
// notes) for sharing. Drawn on a canvas in this browser; nothing is uploaded.
// It holds only what your page already shows the whole class: your name, your
// photo, your quote and the notes you chose to pin, plus the site's name.
import { LINE, wrap, clip, biggestFirst, packNotes, drawPaper } from './notelayout.js';

export const STORY_W = 1080;
export const STORY_H = 1920;
const FONT = '"JetBrains Mono", ui-monospace, Menlo, monospace';
const SIDE = 72; // margin
const WIDE = STORY_W - 2 * SIDE;
// Instagram covers the very top and bottom of a story, so content stays between.
const TOP = 200;
const BOTTOM = 1700;
const PAD = 36; // inside a note
const GAP = 32; // between notes
// Note text sizes: every note in one picture has the same one.
const MAX = 52;
const COMFORT = 34; // below this the photo is made smaller first
const MIN = 26; // below this long notes are cut instead

// A block of header text: the largest size (from `max` down to `min`) at which
// it takes at most `most` lines.
function block(text, { width, max, min, most, bold }, measure) {
  const sized = (t, s) => measure(t, s, bold);
  let size = max;
  let lines = wrap(text, width, size, sized);
  while (lines.length > most && size > min) lines = wrap(text, width, size -= 2, sized);
  return { lines, size, bold, h: Math.round(lines.length * size * 1.3) };
}

// Name, photo and quote. 'big' centres a large photo; 'compact' puts a small one
// beside the name, to leave room for notes. Null if 'big' cannot hold the quote.
function header(mode, { name, quote, hasPhoto }, measure) {
  const big = mode === 'big';
  const side = big ? 420 : 240;
  const beside = !big && hasPhoto ? side + 40 : 0;
  const photo = hasPhoto ? { x: big ? (STORY_W - side) / 2 : SIDE, y: TOP, side } : null;
  const align = big ? 'center' : 'left';
  const x = big ? STORY_W / 2 : SIDE;
  const title = block(name, { width: WIDE - beside, max: big ? 80 : 64, min: big ? 44 : 36, most: big ? 1 : 2, bold: true }, measure);
  let bottom = TOP;
  if (big && photo) bottom += side + 40;
  Object.assign(title, { align, x: x + beside, y: beside ? TOP + Math.max(0, (side - title.h) / 2) : bottom });
  bottom = beside ? Math.max(TOP + side, title.y + title.h) : bottom + title.h;
  let words = null;
  if (quote) {
    words = block(quote.replace(/\n{2,}/g, '\n'), { width: WIDE, max: big ? 38 : 32, min: big ? 30 : 26, most: 6 }, measure);
    if (big && words.lines.length > 6) return null;
    const short = clip(words.lines, 9, WIDE, words.size, measure);
    Object.assign(words, { lines: short.lines, h: Math.round(short.lines.length * words.size * 1.3), align, x, y: bottom + 28 });
    bottom = words.y + words.h;
  }
  return { photo, name: title, quote: words, bottom };
}

// Shares out the spare height, and lets a lone column of short notes be narrow.
function finish(head, size, columns, placed, measure) {
  const column = new Map();
  const cards = placed.map((card) => {
    const row = column.get(card.x) ?? 0;
    column.set(card.x, row + 1);
    let { x, w } = card;
    if (columns === 1) {
      w = Math.min(WIDE, Math.max(WIDE / 2, Math.max(...card.lines.map((l) => measure(l, size))) + 2 * PAD));
      x = (WIDE - w) / 2;
    }
    return { ...card, row, x: SIDE + x, w };
  });
  const rows = Math.max(0, ...column.values());
  const spare = Math.max(0, BOTTOM - Math.max(0, ...cards.map((c) => c.y + c.h)));
  const more = rows > 1 ? Math.min(24, spare / rows) : 0;
  const down = cards.length ? (spare - (rows - 1) * more) / 2 : 0;
  return { header: head, size, cards: cards.map((c) => ({ ...c, y: c.y + down + c.row * more })) };
}

// Where everything goes. Pure, so tests can run it.
export function storyLayout(content, measure) {
  // Runs of blank lines are squeezed in the picture only; the PDF keeps them.
  const texts = content.pinned.map((text) => text.replace(/\n{3,}/g, '\n\n').trim());
  const notesAt = (size, columns) => {
    const inner = (WIDE - (columns - 1) * GAP) / columns - 2 * PAD;
    return biggestFirst(texts.map((text, colour) => ({ colour, lines: wrap(text, inner, size, measure) })));
  };
  const pack = (notes, head, size, columns) => packNotes(notes,
    { columns, width: WIDE, top: head.bottom + 56, bottom: BOTTOM, line: Math.round(size * LINE), pad: PAD, gap: GAP });

  for (const mode of ['big', 'compact']) {
    const head = header(mode, content, measure);
    if (!head) continue;
    for (let size = MAX; size >= (mode === 'big' ? COMFORT : MIN); size -= 2) {
      for (const columns of texts.length > 1 ? [1, 2] : [1]) {
        const { placed, rest } = pack(notesAt(size, columns), head, size, columns);
        if (!rest.length) return finish(head, size, columns, placed, measure);
      }
    }
  }
  // Too much for one picture even at the smallest size: every long note is cut
  // at the same number of lines and says so. The board and PDF have it all.
  const head = header('compact', content, measure);
  const columns = texts.length > 2 ? 2 : 1;
  const inner = (WIDE - (columns - 1) * GAP) / columns - 2 * PAD;
  const notes = notesAt(MIN, columns);
  let cap = Math.ceil((BOTTOM - head.bottom) / (MIN * LINE));
  let result;
  do {
    result = pack(notes.map((n) => (n.lines.length <= cap ? n
      : { ...n, ...clip(n.lines, cap - 1, inner, MIN, measure) })), head, MIN, columns);
  } while (result.rest.length && --cap > 2);
  return finish(head, MIN, columns, result.placed, measure);
}

export async function drawStory({ name, quote, photo, pinned }) {
  await document.fonts?.load(`24px ${FONT}`).catch(() => {});
  const canvas = Object.assign(document.createElement('canvas'), { width: STORY_W, height: STORY_H });
  const ctx = canvas.getContext('2d');
  const font = (size, bold) => `${bold ? 'bold ' : ''}${size}px ${FONT}`;
  const measure = (text, size, bold) => {
    ctx.font = font(size, bold);
    return ctx.measureText(text).width;
  };
  const hasPhoto = Boolean(photo?.startsWith('data:image/jpeg;base64,'));
  const layout = storyLayout({ name, quote, hasPhoto, pinned }, measure);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, STORY_W, STORY_H);
  ctx.fillStyle = '#666666';
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText('UNSAID NOTES', SIDE, 150);
  if (layout.header.photo) {
    const picture = new Image();
    picture.src = photo;
    await picture.decode();
    const { x, y, side } = layout.header.photo;
    ctx.drawImage(picture, x, y, side, side);
  }
  for (const words of [layout.header.name, layout.header.quote]) {
    if (!words) continue;
    ctx.fillStyle = '#111111';
    ctx.font = font(words.size, words.bold);
    ctx.textAlign = words.align;
    words.lines.forEach((row, i) => ctx.fillText(row, words.x, words.y + words.size + i * words.size * 1.3));
  }
  ctx.textAlign = 'left';
  for (const card of layout.cards) {
    drawPaper(ctx, card, { size: layout.size, pad: PAD, font: FONT, ink: '#222222', note: 'more on my page →' });
  }
  return canvas;
}

// PNG, lossless: the highest quality a canvas gives.
export const storyBlob = (canvas) => new Promise((resolve, reject) =>
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not draw the story image.'))), 'image/png'));
