// The dates, domain and repository from config.js, as the pages show them.
import { SCHEDULE, TIME_ZONE, EMAIL_DOMAIN, REPO_URL } from './config.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Read straight from the schedule text, so the device's time zone cannot
// change it. "10 Jan"
export function dayOf(at) {
  const [, month, day] = at.match(/^\d{4}-(\d{2})-(\d{2})/);
  return `${Number(day)} ${MONTHS[month - 1]}`;
}
// "10 Jan, 12:00 IST"
export const istLabel = (at) => `${dayOf(at)}, ${at.slice(11, 16)} ${TIME_ZONE}`;

// The same two, by stage number in SCHEDULE.
export const day = (stage) => dayOf(SCHEDULE[stage][1]);
export const when = (stage) => istLabel(SCHEDULE[stage][1]);

// Fills the static pages: <span data-when="1">, <span data-day="1">,
// <span data-domain>, <span data-zone>, and links to the repository.
if (globalThis.document?.querySelectorAll) {
  for (const el of document.querySelectorAll('[data-when]')) {
    el.textContent = when(el.dataset.when);
    if (el.tagName === 'TIME') el.dateTime = SCHEDULE[el.dataset.when][1];
  }
  for (const el of document.querySelectorAll('[data-day]')) el.textContent = day(el.dataset.day);
  for (const el of document.querySelectorAll('[data-domain]')) el.textContent = EMAIL_DOMAIN;
  for (const el of document.querySelectorAll('[data-zone]')) el.textContent = TIME_ZONE;
  const placeholder = 'https://github.com/YOUR-NAME/YOUR-REPO';
  for (const a of document.querySelectorAll(`a[href^="${placeholder}"]`)) {
    a.setAttribute('href', a.getAttribute('href').replace(placeholder, REPO_URL));
  }
}
