// Draws docs/architecture.drawio as docs/architecture.svg (boxes, labels and
// arrows only), so the diagram can be viewed on GitHub without draw.io.
//   node tools/drawio-to-svg.js
// Run after editing the .drawio. Plain Node, no dependencies.
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync(new URL('../docs/architecture.drawio', import.meta.url), 'utf8');
const esc = (t) => t.replace(/&(?!amp;|lt;|gt;|quot;|#)/g, '&amp;').replace(/</g, '&lt;');
const unesc = (t) => t.replace(/&#10;/g, '\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const attr = (s, name) => new RegExp(`${name}="([^"]*)"`).exec(s)?.[1];
const style = (s, key) => new RegExp(`(?:^|;)${key}=([^;]*)`).exec(s ?? '')?.[1];

const cells = [];
for (const m of src.matchAll(/<mxCell ([^>]*?)(?:\/>|>\s*(<mxGeometry[^>]*?)(?:\/>|>))/g)) {
  const a = m[1];
  const g = m[2] ?? '';
  const num = (k) => Number(attr(g, k) ?? 0);
  cells.push({
    id: attr(a, 'id'), value: unesc(attr(a, 'value') ?? ''), style: attr(a, 'style') ?? '',
    vertex: a.includes('vertex="1"'), edge: a.includes('edge="1"'),
    source: attr(a, 'source'), target: attr(a, 'target'),
    x: num('x'), y: num('y'), w: num('width'), h: num('height'),
  });
}
const byId = new Map(cells.map((c) => [c.id, c]));
const box = cells.filter((c) => c.vertex && c.w > 0);
const centre = (c) => [c.x + c.w / 2, c.y + c.h / 2];

// Edges drawn between two points (the legend) instead of two boxes.
const points = [...src.matchAll(/<mxCell [^>]*edge="1"[^>]*>\s*<mxGeometry[^>]*>\s*<mxPoint x="([-\d.]+)" y="([-\d.]+)" as="sourcePoint"\/>\s*<mxPoint x="([-\d.]+)" y="([-\d.]+)" as="targetPoint"\/>/g)];

const back = [];
const front = [];
const arrows = []; // containers, then arrows, then boxes on top, so arrows never cross a box's text
const isContainer = (c) => c.w * c.h > 100000;
const wrap = (line, max) => {
  const rows = [];
  let row = '';
  for (const word of line.split(' ')) {
    if (row && (row + ' ' + word).length > max) { rows.push(row); row = word; } else row = row ? `${row} ${word}` : word;
  }
  return [...rows, row];
};
// Where the line from a's centre towards (tx, ty) leaves a's border.
const exit = (a, tx, ty) => {
  const [cx, cy] = centre(a);
  const dx = tx - cx;
  const dy = ty - cy;
  const k = Math.min(dx ? (a.w / 2) / Math.abs(dx) : Infinity, dy ? (a.h / 2) / Math.abs(dy) : Infinity, 1);
  return [cx + dx * k, cy + dy * k];
};
for (const c of box) {
  const out = isContainer(c) ? back : front;
  const fill = style(c.style, 'fillColor') ?? 'none';
  const stroke = style(c.style, 'strokeColor') ?? 'none';
  const text = style(c.style, 'text') !== undefined || c.style.startsWith('text');
  const dash = style(c.style, 'dashed') === '1' ? ' stroke-dasharray="8 6"' : '';
  if (!text) {
    out.push(`<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${style(c.style, 'strokeWidth') ?? 1}"${dash}/>`);
  }
  if (!c.value) continue;
  const size = Number(style(c.style, 'fontSize') ?? 11);
  const bold = style(c.style, 'fontStyle') === '1' ? ' font-weight="bold"' : '';
  const color = style(c.style, 'fontColor') ?? '#222222';
  const left = text && style(c.style, 'align') === 'left';
  const lines = c.value.split('\n').filter((l) => l).flatMap((l) => (text ? [l] : wrap(l, Math.floor((c.w - 20) / (size * 0.56)))));
  const lh = size * 1.25;
  let y = left || text ? c.y + c.h / 2 - ((lines.length - 1) * lh) / 2 : c.y + c.h / 2 - ((lines.length - 1) * lh) / 2;
  const x = left ? c.x : c.x + c.w / 2;
  for (const line of lines) {
    out.push(`<text x="${x}" y="${y + size / 3}" font-size="${size}"${bold} fill="${color}" text-anchor="${left ? 'start' : 'middle'}">${esc(line)}</text>`);
    y += lh;
  }
}
for (const c of cells.filter((e) => e.edge)) {
  const a = byId.get(c.source);
  const b = byId.get(c.target);
  if (!a || !b) continue;
  const [x1, y1] = exit(a, ...centre(b));
  const [x2, y2] = exit(b, ...centre(a));
  const colour = style(c.style, 'strokeColor') ?? '#555555';
  arrows.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${colour}" stroke-width="1.5" marker-end="url(#arrow)" opacity="0.6"/>`);
  if (c.value) arrows.push(`<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2}" font-size="11" fill="#444" text-anchor="middle">${esc(c.value)}</text>`);
}
for (const p of points) {
  const colour = /strokeColor=([^;"]*)/.exec(p[0])?.[1] ?? '#555555';
  arrows.push(`<line x1="${p[1]}" y1="${p[2]}" x2="${p[3]}" y2="${p[4]}" stroke="${colour}" stroke-width="3" marker-end="url(#arrow)"/>`);
}
// Boxes first, arrows on top would hide text: draw arrows before labels is
// not needed because arrows are thin and translucent.
const model = /<mxGraphModel[^>]*pageWidth="(\d+)" pageHeight="(\d+)"/.exec(src);
const [width, height] = [model[1], model[2]];
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="system-ui, sans-serif">
<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#555"/></marker></defs>
<rect width="100%" height="100%" fill="#ffffff"/>
${[...back, ...arrows, ...front].join('\n')}
</svg>
`;
// web/ gets a copy, shown on the site under "Under the hood".
for (const out of ['../docs/architecture.svg', '../web/architecture.svg']) {
  writeFileSync(new URL(out, import.meta.url), svg);
}
console.log(`docs/architecture.svg: ${box.length} boxes`);
