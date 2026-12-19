// "Download my page as a PDF", for after the board is live. Built entirely in
// this browser from notes it has already opened: nothing is sent anywhere
// (rule 1). Each page is drawn on a canvas, so any script or emoji a note
// uses comes out right, and the canvases are wrapped in a tiny PDF file with
// no library. Page 1 is your board page with the pinned notes; the pages after
// it hold all your notes as sticky notes, two columns to a page (the layout
// maths is in notelayout.js).
import { LINE, wrap, biggestFirst, packNotes, drawPaper } from './notelayout.js';

const W = 1240; // pixels: A4 at about 150 dpi
const H = 1754;
const PAPER = '#ffffff';
const INK = '#111111';
const PENCIL = '#666666';
const LINE_COLOUR = '#e4e4e4';
const FONT = '"JetBrains Mono", ui-monospace, Menlo, monospace';

// A PDF whose pages are each one full-page JPEG. `images` is a list of
// { jpeg: Uint8Array, width, height }. Pure, so tests can run it in Node.
export function buildPdf(images) {
  const text = new TextEncoder();
  const parts = [];
  const offsets = [];
  let size = 0;
  const push = (piece) => {
    const bytes = typeof piece === 'string' ? text.encode(piece) : piece;
    parts.push(bytes);
    size += bytes.length;
  };
  const object = (number, ...body) => {
    offsets[number] = size;
    push(`${number} 0 obj\n`);
    body.forEach(push);
    push('\nendobj\n');
  };

  // A4 in PDF points.
  const pageW = 595;
  const pageH = 842;
  push('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${images.length} /Kids [${images.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
  images.forEach((image, i) => {
    const page = 3 + i * 3;
    const draw = `q ${pageW} 0 0 ${pageH} 0 0 cm /Pic Do Q`;
    object(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Pic ${page + 2} 0 R >> >> /Contents ${page + 1} 0 R >>`);
    object(page + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    object(page + 2,
      `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.jpeg.length} >>\nstream\n`,
      image.jpeg, '\nendstream');
  });
  const total = 3 + images.length * 3; // objects 1..total-1, plus the free entry 0
  const xref = size;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let n = 1; n < total; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const file = new Uint8Array(size);
  let at = 0;
  for (const piece of parts) { file.set(piece, at); at += piece.length; }
  return file;
}

const PAD = 28; // inside a sticky note
const GAP = 28; // between sticky notes
const SIDE = 100; // page margin
const FLOOR = H - 90; // nothing goes below this
// Note text sizes: one size is used for the whole file.
const MAX = 26;
const MIN = 20;

// A blank page with the header: the site's name, and `right` opposite it.
function newPage(right) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  label(ctx, 'UNSAID NOTES', SIDE, 130);
  label(ctx, right, W - SIDE, 130, 'right');
  ctx.fillStyle = LINE_COLOUR;
  ctx.fillRect(SIDE, 160, W - 2 * SIDE, 2);
  return { canvas, ctx };
}

function label(ctx, text, x, y, align = 'left') {
  ctx.fillStyle = PENCIL;
  ctx.font = `22px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  ctx.textAlign = 'left';
}

// Which note goes on which page: the pinned ones under the header of page 1,
// then every note from a new page. Nothing is cut: pages are added, and a note
// taller than a page is continued. The largest text size that needs at most
// three pages is used. Pure, so tests can run it.
export function pdfPlan({ headerBottom, pinned, notes }, measure) {
  const plan = (size) => {
    const inner = (W - 2 * SIDE - GAP) / 2 - 2 * PAD;
    const pages = [{ label: pinned.length ? 'PINNED NOTES' : '', cards: [] }];
    const section = (texts, title, top) => {
      let rest = biggestFirst(texts.map((text, colour) => ({ colour, lines: wrap(text, inner, size, measure) })));
      while (rest.length) {
        const page = pages.at(-1);
        const packed = packNotes(rest, { columns: 2, width: W - 2 * SIDE, top, bottom: FLOOR,
          line: Math.round(size * LINE), pad: PAD, gap: GAP, split: true });
        page.cards = packed.placed.map((card) => ({ ...card, x: SIDE + card.x }));
        rest = packed.rest;
        if (rest.length) pages.push({ label: title, cards: [] });
        top = 200;
      }
    };
    section(pinned, 'PINNED NOTES (CONTINUED)', headerBottom + 30);
    if (notes.length) {
      pages.push({ label: 'ALL YOUR NOTES', cards: [] });
      section(notes, 'ALL YOUR NOTES (CONTINUED)', 200);
    }
    return { size, pages };
  };
  let result = plan(MAX);
  while (result.pages.length > 3 && result.size > MIN) result = plan(result.size - 1);
  return result;
}

async function loadPhoto(dataUrl) {
  const picture = new Image();
  picture.src = dataUrl;
  await picture.decode();
  return picture;
}

// Draws page 1's header, as on the board: photo, name and quote. Returns the
// height where the pinned notes can start.
async function drawHeader(ctx, { name, quote, photo }, measure) {
  const picture = photo?.startsWith('data:image/jpeg;base64,') ? await loadPhoto(photo) : null;
  const side = 300;
  if (picture) ctx.drawImage(picture, SIDE, 210, side, side);
  const textX = picture ? SIDE + side + 48 : SIDE;
  const textW = W - SIDE - textX;
  ctx.fillStyle = INK;
  let y = 210;
  const write = (text, max, min, most, weight) => {
    const sized = (t, s) => { ctx.font = `${weight}${s}px ${FONT}`; return ctx.measureText(t).width; };
    let size = max;
    let lines = wrap(text, textW, size, sized);
    while (lines.length > most && size > min) lines = wrap(text, textW, size -= 2, sized);
    ctx.font = `${weight}${size}px ${FONT}`;
    for (const row of lines) { ctx.fillText(row, textX, y + size); y += Math.round(size * LINE); }
    y += 20;
  };
  write(name, 56, 28, 2, 'bold ');
  if (quote) write(quote, 28, 22, 8, '');
  return Math.max(picture ? 210 + side : 0, y) + 50;
}

const toJpeg = (canvas) => new Promise((resolve, reject) => canvas.toBlob(
  async (blob) => (blob ? resolve({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: W, height: H }) : reject(new Error('Could not draw the page.'))),
  'image/jpeg', 0.9));

// The notes that go in the file: every one you have not hidden, as in the
// inbox, unless you tick the box to include the hidden ones too.
export const notesForPdf = (notes, withHidden = false) => notes.filter((n) => withHidden || !n.hidden);

// `notes` and `pinned` are plain strings the browser has already opened.
export async function makePdf({ name, quote, photo, pinned, notes }) {
  await document.fonts?.load(`24px ${FONT}`).catch(() => {});
  const first = newPage('Nirma University');
  const measure = (text, size) => { first.ctx.font = `${size}px ${FONT}`; return first.ctx.measureText(text).width; };
  const headerBottom = await drawHeader(first.ctx, { name, quote, photo }, measure);
  const { size, pages } = pdfPlan({ headerBottom, pinned, notes }, measure);
  const images = [];
  for (const [i, page] of pages.entries()) {
    const { canvas, ctx } = i ? newPage(page.label) : first;
    if (!i && page.label) label(ctx, page.label, SIDE, headerBottom);
    for (const card of page.cards) drawPaper(ctx, card, { size, pad: PAD, font: FONT, ink: INK });
    label(ctx, `${i + 1} of ${pages.length}`, W / 2, H - 45, 'center');
    images.push(await toJpeg(canvas));
  }
  return new Blob([buildPdf(images)], { type: 'application/pdf' });
}
