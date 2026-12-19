// A thank-you screen, shown once right after a member sends feedback and
// reachable from the footer from reveal day on. Plain text only (rule 9).
// Some readers got no notes at all, so nothing here may assume they did.
// The cards are kept short, and about the same length, so they fill a desktop
// screen without scrolling.
import { h } from './dom.js';

// The Nirma University Counselling Centre, as on nirmauni.ac.in under Campus
// Life > Counselling Centre (checked 19 December 2026).
export const COUNSELLING = 'sapna.bhatt@nirmauni.ac.in';

const HEAVY = 'If things feel heavy';
const AGAIN = 'Help it happen again';
export const INTRO = 'Thank you for being part of this. Saying something kind and meaning it takes courage, and every note here is someone deciding to.';
export const CARDS = [
  { title: 'Why we made it', text: 'We are around each other all day and still more cut off than we admit. Social media crowds out plain talk, and too many people go unappreciated. This was a small campaign against that.' },
  { title: 'Fewer notes than you hoped?', text: 'It says nothing about your worth. People get busy, feel shy or miss the signup date, and some only think of what to say too late. The site never counts or shows how many notes anyone got.' },
  { title: 'Now say one out loud', list: [
    'Tell someone in person what you value about them.',
    'Say hello to someone new.',
    'Ask a friend how they really are, then listen.',
    'Talk about your notes and share them with friends: it is encouraged.'] },
  { title: 'Before 15 January', text: 'The database is emptied then: accounts, notes, pages and feedback. To keep yours, open your notes, go to My page, press Preview, then PDF. Hidden notes are left out unless you tick them.' },
  { title: AGAIN, text: 'We hope this becomes a yearly thing. Say what worked and what did not in Feedback (from 1 January), or take the code and run one for your own group.' },
  { title: HEAVY, text: 'Loneliness is common, not a weakness. Talk to a friend, the Nirma Counselling Centre or Tele-MANAS.' },
];
export const PARAGRAPHS = [INTRO, ...CARDS.flatMap((c) => c.list ?? [c.text])];

// The README address lives in index.html only, so this copies that link.
function ownGroupLink() {
  const link = document.querySelector('#landing a[href$="#run-one-for-your-own-group"]').cloneNode();
  link.textContent = 'How to run your own';
  return h('p', {}, link);
}

const contacts = () => h('ul', { className: 'thanks-help' },
  h('li', {}, 'Counselling: Institute of Management, ground floor, by the Management Library. ',
    h('a', { href: `mailto:${COUNSELLING}`, textContent: COUNSELLING })),
  h('li', {}, 'Tele-MANAS: ', h('a', { href: 'tel:14416', textContent: '14416' }), ' (free, 24 hours)'));

export function drawThanks(root) {
  root.replaceChildren(h('div', { className: 'thanks' },
    h('h2', { textContent: 'Thank you' }),
    h('p', { textContent: INTRO }),
    h('div', { className: 'thanks-cards' }, ...CARDS.map(({ title, text, list }) => h('section', {},
      h('h3', { textContent: title }),
      list ? h('ul', {}, ...list.map((line) => h('li', { textContent: line }))) : h('p', { textContent: text }),
      title === AGAIN ? ownGroupLink() : '',
      title === HEAVY ? contacts() : '')))));
}
