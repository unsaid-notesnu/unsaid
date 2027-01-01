// Your board page: a photo, a quote and up to five pinned notes.
import { request } from './api.js';
import { h, attempt, sayOk, download, icon, iconButton } from './dom.js';
import { EYE } from './peek.js';
import { tip } from './tips.js';
import { makePdf, notesForPdf } from './pdf.js';
import { startCrop } from './crop.js';
import { drawStory, storyBlob } from './story.js';
import { isTouch } from './screen.js';
import { when } from './when.js';

const MAX_PINS = 5;
const MAX_PHOTO_SIDE = 400; // pixels, on the longer side (crop.js MAX_SIDE)

// The size a photo is redrawn at: never larger than MAX_PHOTO_SIDE, never
// enlarged.
export function photoSize(width, height) {
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export const photoElement = (photo) => photo?.startsWith('data:image/jpeg;base64,')
  && h('img', { src: photo, alt: '', className: 'photo' });

// The signature is whatever the sender typed, so it is labelled unchecked.
export const withSignature = (n) =>
  (n.signedAs ? `${n.text}\n(signed as ${n.signedAs}, not checked)` : n.text);

// Only the notes passed in leave the browser as readable text.
export async function savePage(token, { quote, photo, published }, notes) {
  await request(token, 'rest/v1/rpc/save_page', {
    quote: quote.trim() || null,
    photo,
    published,
    pins: notes.map((n) => ({
      note_id: n.id,
      text: withSignature(n),
    })),
  });
}

const ICONS = {
  pdf: ['M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M12 10v7', 'M9 14l3 3 3-3'],
  edit: ['M4 20l1-4L16 5l3 3L8 19z', 'M14 7l3 3'],
  board: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
  view: EYE,
  picture: ['M4 4h16v16H4z', 'M4 16l5-5 4 4 3-3 4 4', 'M15.5 8.5h.01'],
  save: ['M5 3h11l3 3v15H5z', 'M8 3v6h8V3', 'M8 21v-7h8v7'],
  remove: ['M5 7h14', 'M9 7V4h6v3', 'M7 7l1 13h8l1-13'],
};

// Your page as the class will see it: photo, name, quote, pinned notes.
export function pageCard({ name, quote, photo, pinned }) {
  return h('article', { className: 'page-card' },
    h('div', { className: 'page-card-head' },
      photoElement(photo) || h('div', { className: 'page-card-blank', textContent: [...name][0]?.toUpperCase() ?? '?' }),
      h('div', {}, h('h3', { textContent: name }), quote && h('blockquote', { textContent: quote }))),
    h('div', { className: 'page-card-notes' }, ...(pinned.length
      ? pinned.map((text, i) => h('p', { className: `sticky s${i % 5}`, textContent: text }))
      : [h('p', { className: 'small', textContent: 'No pinned notes.' })])));
}

// The saved JPEG as a file again, so it can be cropped a second time.
const asBlob = (dataUrl) => new Blob([Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0))], { type: 'image/jpeg' });

// Moves `el` with `move()`, then slides it from where it was.
function glide(el, move) {
  const from = el.getBoundingClientRect();
  move();
  const to = el.getBoundingClientRect();
  if (!to.width || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)`, zIndex: 5 }, { transform: 'none', zIndex: 5 }],
    { duration: 450, easing: 'ease-in-out' });
}

// me: { name, onSaved(), openBoard() }. Sets me.refresh, to call when a note
// is hidden or restored in the inbox.
export async function showPageEditor(token, root, notes, me) {
  const [[page = {}], pins, hidden] = await Promise.all([
    request(token, 'rest/v1/rpc/my_page', {}),
    request(token, 'rest/v1/rpc/my_pins', {}),
    request(token, 'rest/v1/rpc/my_hidden_items', {}),
  ]);
  let photo = page.photo ?? null;
  let original = null; // the file last picked, kept in memory for "Edit photo"
  let saved = Boolean(page.quote || page.photo || pins.length);
  const problem = h('p', { role: 'alert' });
  const quote = h('textarea', { rows: 3, maxLength: 300, value: page.quote ?? '', placeholder: 'Your quote, or a few lines about you' });

  // ---- Photo: always square --------------------------------------------
  const preview = h('div', { className: 'photo-slot' });
  const file = h('input', { type: 'file', accept: 'image/*', className: 'visually-hidden' });
  // While the crop step is open, finishes it, so Save never drops the photo.
  let finishCrop = null;
  const crop = async (source) => {
    finishCrop = await startCrop(preview, source, (cropped) => { photo = cropped; drawPhoto(); }, () => drawPhoto());
  };
  const drawPhoto = () => {
    finishCrop = null;
    file.value = '';
    preview.replaceChildren(photo
      ? h('div', { className: 'photo-frame' }, photoElement(photo),
        h('div', { className: 'photo-actions' },
          iconButton(ICONS.edit, 'Edit photo', attempt(problem, () => crop(original ?? asBlob(photo))), 'photo-button'),
          iconButton(ICONS.remove, 'Remove photo', () => { photo = original = null; drawPhoto(); }, 'photo-button')))
      : h('label', { className: 'photo-add' }, file, h('span', { textContent: '+ Add a photo' })));
  };
  // The picked file goes to the crop step; only the cropped pixels are kept.
  file.onchange = attempt(problem, async () => {
    if (!file.files[0]) return;
    original = file.files[0];
    await crop(original);
  });

  // ---- Pins: a click moves a note between the two sides -------------------
  const pinned = new Set(pins.map((p) => p.note_id));
  const chosen = new Set(notes.filter((n) => pinned.has(n.id)).slice(0, MAX_PINS));
  const ticked = () => notes.filter((n) => chosen.has(n));
  const counter = h('span', { className: 'pin-count', role: 'status' });
  const pool = h('div', { className: 'scroller pin-grid' });
  const board = h('div', { className: 'pin-grid pinned-grid' });
  const cards = notes.map((note, i) => {
    const card = h('button', { type: 'button', className: `pin-card s${i % 5}`, ariaPressed: 'false' },
      h('span', { className: 'pin-text clamp', textContent: note.text }),
      h('span', { className: 'pin-mark', ariaHidden: 'true' }));
    card.onclick = () => {
      if (chosen.has(note)) chosen.delete(note);
      else if (chosen.size < MAX_PINS) chosen.add(note);
      else return;
      glide(card, refresh);
      card.focus({ preventScroll: true });
    };
    return { note, card };
  });
  // At the limit the other cards say so and ignore clicks; they stay focusable.
  const refresh = () => {
    for (const { note, card } of cards) {
      card.setAttribute('aria-pressed', String(chosen.has(note)));
      card.setAttribute('aria-disabled', String(chosen.size >= MAX_PINS && !chosen.has(note)));
      card.querySelector('.pin-mark').textContent = chosen.has(note) ? 'Unpin' : 'Pin';
    }
    board.replaceChildren(...(chosen.size ? cards.filter((c) => chosen.has(c.note)).map((c) => c.card)
      : [h('p', { className: 'small', textContent: `${isTouch() ? 'Tap a note below' : 'Click a note'} to pin it here.` })]));
    // Hidden notes are not offered; one that is already pinned stays until unpinned.
    pool.replaceChildren(...cards.filter((c) => !chosen.has(c.note) && !c.note.hidden).map((c) => c.card));
    counter.textContent = `${chosen.size}/${MAX_PINS} pinned`;
  };

  // A page that was never saved starts shown on the board.
  const published = h('input', { type: 'checkbox', checked: page.published ?? true });
  const current = () => ({ name: me.name, quote: quote.value.trim(), photo, pinned: ticked().map(withSignature) });

  // ---- The saved page, with the downloads ---------------------------------
  function view() {
    finishCrop?.();
    const content = current();
    problem.textContent = '';
    const withHidden = h('input', { type: 'checkbox' });
    root.replaceChildren(h('div', { className: 'page-view' },
      h('p', { className: 'small', textContent: !saved ? 'Not saved yet, so only you can see this.'
        : published.checked ? `This is your page. Your group can see it on the board from ${when(4)}.`
          : 'This is your page. It is not shown on the board.' }),
      pageCard(content),
      h('div', { className: 'row center page-actions' },
        iconButton(ICONS.pdf, 'Download a PDF of your page and your notes', attempt(problem, async () => {
          sayOk(problem, 'Making your PDF…');
          const all = notesForPdf(notes, withHidden.checked).map(withSignature);
          download(await makePdf({ ...content, notes: all }), 'my-unsaid-notes.pdf');
          sayOk(problem, 'PDF saved.');
        }), 'quiet', 'PDF'),
        iconButton(ICONS.picture, 'Download your page as a picture, to share', attempt(problem, async () => {
          sayOk(problem, 'Making your picture…');
          download(await storyBlob(await drawStory(content)), 'my-unsaid-page.png');
          sayOk(problem, 'Picture saved.');
        }), 'quiet', 'Picture'),
        iconButton(ICONS.edit, 'Edit page', edit, 'quiet', 'Edit'),
        iconButton(ICONS.board, 'See the board', () => me.openBoard(), 'quiet', 'Board')),
      notes.some((n) => n.hidden) && h('label', { className: 'pick' }, withHidden, 'Include hidden notes in the PDF'),
      problem));
    root.scrollTop = 0;
  }

  function edit() {
    problem.textContent = '';
    const pinList = notes.length > 0 && h('fieldset', { className: 'pin-picker' },
      h('legend', {}, 'Your notes ',
        tip('Your division can read what you pin', 'Pinning is the one time a note leaves your browser unsealed. Only the notes you pin are sent, and only when you save.', 'The pinned notes, your quote and your photo, as readable text and a small picture.')),
      pool);
    // replaceChildren would print a false as text, so those are filtered out.
    root.replaceChildren(...[
      hidden.length > 0 && h('p', { className: 'warning', textContent: 'Something on your page was reported and is now hidden. Change it to replace it.' }),
      h('div', { className: 'page-editor' }, h('div', { className: 'page-left' },
        h('p', { className: 'field-name' }, 'Photo ', tip('(any aesthetic photo)', 'Put any aesthetic photo of your choice: it does not have to be your face. A view, a pet, a poster, anything you like.', 'A small re-drawn square picture, with no location or camera details.')),
        preview,
        h('label', {}, 'Quote / About me ', tip('(what goes here?)', 'Write whatever you want to be displayed: a favourite quote, a line about you, your interests. Classmates see it on your yearbook page.', 'Your text, up to 300 characters, shown to classmates on the board.'), quote),
        notes.length > 0 && h('section', { className: 'pinned-zone', ariaLabel: 'Pinned notes' },
          h('p', { className: 'field-name' }, 'On your page: ', counter), board)), pinList),
      h('div', { className: 'bar' },
        h('label', { className: 'pick' }, published, 'Show on the board'),
        iconButton(ICONS.view, 'Preview and download', view, 'quiet', 'Preview'),
        h('button', { type: 'button', className: 'save-page with-icon', onclick: attempt(problem, async () => {
          finishCrop?.();
          await savePage(token, { quote: quote.value, photo, published: published.checked }, ticked());
          saved = true;
          me.onSaved();
          view();
        }) }, icon(...ICONS.save), 'Save')),
      problem,
    ].filter(Boolean));
  }

  me.refresh = refresh;
  drawPhoto();
  refresh();
  edit();
}
