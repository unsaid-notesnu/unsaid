// How sticky notes are laid out in the two downloads (story.js and pdf.js).
// All the maths is pure: `measure(text, size)` gives a width in pixels, so the
// tests can run it without a canvas.

export const LINE = 1.45; // line height, as a multiple of the text size
export const STICKY = ['#fff3a8', '#ffc9d6', '#bfe3ff', '#c9f2c7', '#e3d0ff']; // as --sticky-1..5
const TILT = [-1, 0.8, -0.6, 0.7, -0.8]; // degrees, as mypage.css

// Whole characters, so an emoji is never broken in half.
const graphemes = (s) => (globalThis.Intl?.Segmenter
  ? Array.from(new Intl.Segmenter().segment(s), (part) => part.segment)
  : [...s]);

// Lines that fit `width`: broken at spaces, and inside a word only if that one
// word is wider than a line. The writer's own line breaks are kept.
export function wrap(text, width, size, measure) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next, size) <= width) { line = next; continue; }
      if (line) lines.push(line);
      line = '';
      if (measure(word, size) <= width) { line = word; continue; }
      for (const letter of graphemes(word)) {
        if (line && measure(line + letter, size) > width) { lines.push(line); line = ''; }
        line += letter;
      }
    }
    lines.push(line);
  }
  return lines;
}

// The first `cap` lines, the last one ending in "…" if anything was left out.
export function clip(lines, cap, width, size, measure) {
  if (lines.length <= cap) return { lines, cut: false };
  const kept = lines.slice(0, cap);
  const last = graphemes(kept[cap - 1]);
  while (last.length && measure(`${last.join('')}…`, size) > width) last.pop();
  kept[cap - 1] = `${last.join('')}…`;
  return { lines: kept, cut: true };
}

// Biggest first, so the small ones fill the gaps, and a note that has to be
// continued starts top left. Each keeps its colour.
export const biggestFirst = (notes) => [...notes].sort((a, b) => b.lines.length - a.lines.length);

// Puts already-wrapped notes into `columns`, each under the shortest column so
// far. One that does not fit waits while smaller ones are tried. Returns those
// placed and those left over. With `split`, a note taller than a whole column
// is continued, never cut.
export function packNotes(notes, { columns, width, top, bottom, line, pad, gap, split = false }) {
  const w = (width - (columns - 1) * gap) / columns;
  const ends = Array(columns).fill(top);
  const placed = [];
  const rest = [];
  const queue = [...notes];
  while (queue.length) {
    const note = queue.shift();
    const label = note.cut || note.continued ? 1 : 0; // a line for "continued" or "more"
    const h = (note.lines.length + label) * line + 2 * pad;
    const column = ends.indexOf(Math.min(...ends));
    const place = (card, height) => {
      placed.push({ ...card, x: column * (w + gap), y: ends[column], w, h: height });
      ends[column] += height + gap;
    };
    if (ends[column] + h <= bottom) { place(note, h); continue; }
    const fit = Math.floor((bottom - ends[column] - 2 * pad) / line) - label;
    if (!split || h <= bottom - top || fit < 4) { rest.push(note); continue; }
    place({ ...note, lines: note.lines.slice(0, fit) }, (fit + label) * line + 2 * pad);
    queue.unshift({ ...note, lines: note.lines.slice(fit), continued: true });
  }
  return { placed, rest };
}

// One tilted, shadowed paper with its lines, on a canvas.
export function drawPaper(ctx, card, { size, pad, font, ink, note = '' }) {
  const { x, y, w, h, colour, lines, continued, cut } = card;
  const line = Math.round(size * LINE);
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((TILT[colour % TILT.length] * 0.6 * Math.PI) / 180);
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = STICKY[colour % STICKY.length];
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.shadowColor = 'transparent';
  ctx.textAlign = 'left';
  const left = -w / 2 + pad;
  let at = -h / 2 + pad + size;
  const label = (text) => {
    ctx.fillStyle = '#666666';
    ctx.font = `italic ${Math.round(size * 0.8)}px ${font}`;
    ctx.fillText(text, left, at);
    at += line;
  };
  if (continued) label('(continued)');
  ctx.fillStyle = ink;
  ctx.font = `${size}px ${font}`;
  for (const row of lines) { ctx.fillText(row, left, at); at += line; }
  if (cut) label(note);
  ctx.restore();
}
