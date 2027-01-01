// Photo crop step: drag to position, a slider to zoom, inside a fixed frame.
// Everything is drawn on a canvas in this browser. Only the cropped pixels
// are kept, so the place, camera and time in the original file are left
// behind, and the original is never uploaded (rule 1 and the photo claim in
// AUDIT.md). No library.
import { h, button } from './dom.js';

export const FRAMES = { square: 1 }; // width / height: every photo is square
export const MAX_SIDE = 400; // pixels, on the longer side of the saved photo
export const MAX_ZOOM = 4;

// The part of the picture inside the frame, in the picture's own pixels.
// zoom 1 is the largest part that fits (the frame just covered); the centre
// is clamped so the frame never leaves the picture. Pure, so tests run it.
export function cropRect(width, height, aspect, zoom, cx, cy) {
  const fit = Math.min(width, height * aspect); // widest crop at zoom 1
  const sw = fit / Math.min(Math.max(zoom, 1), MAX_ZOOM);
  const sh = sw / aspect;
  const x = Math.min(Math.max(cx, sw / 2), width - sw / 2);
  const y = Math.min(Math.max(cy, sh / 2), height - sh / 2);
  return { sx: x - sw / 2, sy: y - sh / 2, sw, sh, cx: x, cy: y };
}

// The saved size: the longer side is at most MAX_SIDE, never enlarged.
export function outputSize(rect, aspect) {
  const longSide = aspect >= 1 ? rect.sw : rect.sh;
  const scale = Math.min(1, MAX_SIDE / longSide);
  return { width: Math.round(rect.sw * scale), height: Math.round(rect.sh * scale) };
}

// Opens the crop step for `file` inside `where`. Calls onDone(dataUrl) with a
// small JPEG, or onCancel(). Redrawing on a canvas is what strips EXIF.
// Returns a function that finishes the crop as it stands.
export async function startCrop(where, file, onDone, onCancel) {
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error('This photo could not be opened. Try a JPG or PNG, or take a screenshot of it and use that.');
  });
  const aspect = FRAMES.square;
  let zoom = 1;
  let cx = picture.width / 2;
  let cy = picture.height / 2;
  const canvas = h('canvas', { className: 'crop-frame', tabIndex: 0, width: 240, height: 240 });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Photo crop. Drag to move, or use the arrow keys.');
  const slider = h('input', { type: 'range', min: 1, max: MAX_ZOOM, step: 0.01, value: 1, ariaLabel: 'Zoom' });

  const draw = () => {
    canvas.height = Math.round(canvas.width / aspect);
    const r = cropRect(picture.width, picture.height, aspect, zoom, cx, cy);
    cx = r.cx; cy = r.cy;
    canvas.getContext('2d').drawImage(picture, r.sx, r.sy, r.sw, r.sh, 0, 0, canvas.width, canvas.height);
  };
  const move = (dx, dy) => { // screen pixels, as a share of the frame
    const r = cropRect(picture.width, picture.height, aspect, zoom, cx, cy);
    cx -= dx * r.sw / canvas.clientWidth;
    cy -= dy * r.sw / canvas.clientWidth;
    draw();
  };
  let last = null;
  canvas.onpointerdown = (e) => { last = e; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = (e) => { if (last) { move(e.clientX - last.clientX, e.clientY - last.clientY); last = e; } };
  canvas.onpointerup = canvas.onpointercancel = () => { last = null; };
  canvas.onkeydown = (e) => {
    const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
    if (!step) return;
    e.preventDefault();
    move(step[0], step[1]);
  };
  slider.oninput = () => { zoom = Number(slider.value); draw(); };

  const finish = () => {
    const r = cropRect(picture.width, picture.height, aspect, zoom, cx, cy);
    const out = h('canvas', outputSize(r, aspect));
    out.getContext('2d').drawImage(picture, r.sx, r.sy, r.sw, r.sh, 0, 0, out.width, out.height);
    onDone(out.toDataURL('image/jpeg', 0.85));
  };
  const use = button('Use this photo', finish);
  where.replaceChildren(h('div', { className: 'cropper' }, canvas, h('div', { className: 'crop-controls' },
    h('label', { className: 'crop-zoom' }, 'Zoom ', slider),
    h('div', { className: 'row' }, use, button('Cancel', onCancel, true)))));
  draw();
  return finish;
}
