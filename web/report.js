// "Report a problem": a member types a short note and sends it. Nothing is
// sent unless they press Send (rule 8: no automatic error logging). What goes
// is the text they wrote, the name of the screen they were on and the site
// build. No name, no ID: the database stores no author either.
import { request } from './api.js';
import { BUILD } from './config.js';
import { h, button } from './dom.js';

export const MAX_LENGTH = 300;

// Which screen is open, by its tab label (a fixed word like "Write").
const screenName = () =>
  document.querySelector('#nav [aria-selected="true"]')?.textContent.slice(0, 40) ?? 'unknown';

export function sendProblem(token, text, route = screenName()) {
  return request(token, 'rest/v1/rpc/report_problem', {
    body: text.trim().slice(0, MAX_LENGTH), route, build: BUILD,
  });
}

// Adds the footer button and the small form it opens.
export function addReportButton(token) {
  const foot = document.querySelector('#member .foot');
  const say = h('span', { role: 'status' });
  const box = h('textarea', { maxLength: MAX_LENGTH, rows: 3, ariaLabel: 'What went wrong?' });
  const send = button('Send', async () => {
    say.textContent = '';
    if (!box.value.trim()) return;
    try {
      await sendProblem(token, box.value);
      box.value = '';
      form.hidden = true;
      say.textContent = 'Sent, thank you. It has no name on it.';
    } catch (error) {
      say.textContent = error.message;
    }
  });
  const form = h('div', { hidden: true },
    h('p', { className: 'small', textContent:
      'Describe what went wrong, in up to 300 characters. Only this text, the screen name and the site version are sent. No name, no time, nothing automatic. Do not include notes or passphrases.' }),
    box, send);
  const open = button('Report a problem', () => { form.hidden = !form.hidden; say.textContent = ''; }, true);
  open.className = 'text'; // reads as a link like the other footer buttons, not a boxed one
  foot.querySelector('#keys-hint').before(open);
  foot.append(form, say);
}
