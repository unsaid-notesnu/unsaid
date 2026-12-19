// Locked previews: how the Write, Notes, My page and Feedback screens will look,
// filled with made-up sample data, for a student who has not joined yet. Pure
// drawing: no request, no stored data, nothing typed here goes anywhere (the
// sample is inert). Every name is clearly invented. Text only (rule 9).
import { h } from './dom.js';

export const SAMPLE_PEOPLE = [
  { name: 'Sample Student', division: 'A', roll: '25bce999' },
  { name: 'Example Classmate', division: 'A', roll: '25bce998' },
  { name: 'Placeholder Person', division: 'B', roll: '25bce997' },
];
export const SAMPLE_NOTES = [
  'Sample note: you explained that lab to me twice and never made me feel slow.',
  'Sample note: thank you for saving me a seat every Monday morning.',
  'Sample note: we have barely spoken, but I have always noticed how kind you are.',
];
const SAMPLE_QUOTE = 'Sample quote: ask me about trains.';

const roll = (p) => `${p.division} · ${p.roll.toUpperCase()}`;

function write() {
  const [to] = SAMPLE_PEOPLE;
  return h('div', { className: 'preview-write' },
    h('ul', { className: 'preview-people' }, ...SAMPLE_PEOPLE.map((p, i) => h('li', {
      className: i ? '' : 'on' }, h('span', { textContent: p.name }),
    h('span', { className: 'small', textContent: roll(p) })))),
    h('div', { className: 'preview-card' },
      h('p', { className: 'small', textContent: `To ${to.name} · ${roll(to)}` }),
      h('textarea', { rows: 5, value: SAMPLE_NOTES[0], disabled: true, ariaLabel: 'Sample note' }),
      h('p', { className: 'small', textContent: 'One note each. Final once sent. Sealed on your device before it leaves.' }),
      h('button', { type: 'button', disabled: true, textContent: 'Send' })));
}

// The real inbox look (inbox.css): a stack of sticky cards, one on top.
// Static: nothing moves, and it shows no total (rule 6).
function notes() {
  const cards = SAMPLE_NOTES.map((text, i) => h('div', {
    className: `paper c${i} ${['on', 'next1', 'next2'][i]}` },
  h('div', { className: 'paper-body' }, h('p', { className: 'note', textContent: text })),
  h('div', { className: 'paper-foot' }, h('p', { className: 'small', textContent: 'Sample signature, not checked' }))));
  return h('div', { className: 'inbox' },
    h('div', { className: 'carousel' }, h('div', { className: 'track' }, ...cards)),
    h('p', { className: 'small place', textContent: 'Note 1' }));
}

function myPage() {
  return h('div', { className: 'preview-page' },
    h('div', { className: 'preview-photo', role: 'img', ariaLabel: 'Sample photo' }, h('span', { textContent: 'Your photo' })),
    h('div', {},
      h('h3', { textContent: SAMPLE_PEOPLE[0].name }),
      h('p', { className: 'preview-quote', textContent: SAMPLE_QUOTE }),
      h('p', { className: 'small', textContent: 'Pinned notes (up to 5)' }),
      ...SAMPLE_NOTES.slice(0, 2).map((text) => h('blockquote', { className: 'preview-card', textContent: text }))));
}

function feedback() {
  return h('div', { className: 'preview-notes' }, ...[
    'Sample feedback: loved the reveal.',
    'Sample feedback: writing could have lasted one more day.',
  ].map((text) => h('blockquote', { className: 'preview-card', textContent: text })));
}

const SCREENS = { Write: write, Notes: notes, 'My page': myPage, Feedback: feedback };

// The body of a locked tab: a banner over the inert sample. No join button:
// these tabs only show before signups open, when nobody can join yet.
export function previewBody(label) {
  const sample = SCREENS[label]();
  sample.setAttribute('inert', '');
  sample.classList.add('preview-sample');
  return h('div', { className: 'preview' },
    h('div', { className: 'preview-banner', role: 'note' },
      h('p', {}, h('strong', { textContent: 'This is a sample. ' }),
        'The people are made up. The real one opens to you once you have signed up.')),
    // The badge sits above the sample, never over its text.
    h('span', { className: 'preview-badge', textContent: 'SAMPLE' }),
    sample);
}

export const PREVIEW_LABELS = Object.keys(SCREENS);
