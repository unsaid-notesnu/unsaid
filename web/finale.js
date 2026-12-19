// The end of the round, shown once the board is live: the class totals and an
// anonymous feedback wall. Totals are class-wide only, never one person's
// count and never one division's (rule 6). Feedback is stored with no author
// and no time (supabase/migrations/0006_feedback_and_problems.sql), and the list arrives already in
// random order, so the wall draws it exactly as received: no sorting, no dates.
// Everything from the database is drawn as text. Styles: feedback.css.
import { request } from './api.js';
import { h, button, attempt } from './dom.js';
import { tip } from './tips.js';

export const FEEDBACK_WORDS = 30;

// Words as the database counts them: runs of non-space characters.
export const wordCount = (text) => text.trim().split(/\s+/).filter(Boolean).length;

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// A tile's number counts up once, when it first scrolls into view. With
// reduced motion it simply shows the number.
function countUp(tile, number, total) {
  const show = (n) => { number.textContent = n.toLocaleString('en-IN'); };
  show(calm() ? total : 0);
  if (calm() || !total) return;
  const run = () => {
    const start = performance.now();
    // A timer rather than requestAnimationFrame, so it also finishes in a background tab.
    const timer = setInterval(() => {
      const p = Math.min(1, (performance.now() - start) / 1400);
      show(Math.round(total * (1 - (1 - p) ** 3)));
      if (p >= 1) clearInterval(timer);
    }, 40);
  };
  new IntersectionObserver((entries, seen) => {
    if (entries[0].isIntersecting) { seen.disconnect(); run(); }
  }, { threshold: 0.4 }).observe(tile);
}

export async function showStats(token, root) {
  const [stats] = await request(token, 'rest/v1/rpc/final_stats', {});
  const tile = (total, label) => {
    const number = h('strong', { className: 'tile-num' });
    const item = h('li', { className: 'tile' }, number, h('span', { className: 'tile-label', textContent: label }));
    countUp(item, number, Number(total));
    return item;
  };
  root.replaceChildren(
    h('h2', { textContent: 'The class, in numbers' }),
    h('p', { className: 'small', textContent: 'Every division together. Never one person, never one division.' }),
    h('ul', { className: 'tiles', ariaLabel: 'Totals for every division together' },
      tile(stats.notes_written, 'notes written'),
      tile(stats.members, 'people'),
      tile(stats.pages_published, 'pages'),
      tile(stats.notes_pinned, 'notes pinned')));
}

// The card for writing feedback, or a thank-you once you have sent yours.
function formCard(token, sent, again, onSent) {
  if (sent) {
    return h('section', { className: 'form-card', id: 'feedback-form' },
      h('h2', { textContent: 'Thank you' }),
      h('p', { textContent: 'You have sent your feedback. It is on the wall, with no name and no time.' }));
  }
  const problem = h('p', { role: 'alert', className: 'small' });
  const box = h('textarea', { id: 'feedback-box', rows: 4, maxLength: 300, placeholder: 'What worked, and what did not?' });
  const count = h('span', { className: 'small', ariaLive: 'polite' });
  const send = button('Send feedback', attempt(problem, async () => {
    if (!box.value.trim()) throw new Error('Write something first.');
    if (wordCount(box.value) > FEEDBACK_WORDS) throw new Error(`Keep it to ${FEEDBACK_WORDS} words.`);
    await request(token, 'rest/v1/rpc/submit_feedback', { body: box.value });
    await again();
    onSent?.();
  }));
  send.className = 'big';
  const update = () => {
    const n = wordCount(box.value);
    count.textContent = `${n} / ${FEEDBACK_WORDS} words`;
    count.classList.toggle('over', n > FEEDBACK_WORDS);
  };
  box.oninput = update;
  update();
  return h('section', { className: 'form-card', id: 'feedback-form' },
    h('h2', { textContent: 'Say something too' }),
    h('p', { className: 'small', textContent: 'Anonymous. Every member can read it. One message each.' }),
    h('label', { className: 'visually-hidden', htmlFor: 'feedback-box', textContent: `Feedback, up to ${FEEDBACK_WORDS} words` }),
    box,
    h('div', { className: 'form-foot' }, h('span', { className: 'row' }, count,
      tip('Who can read it?', 'Every member can read it, in every division. One message each.', 'Your words, and separately that you have sent one. No name or time with the message.')), send),
    problem);
}

// One message as a quote card: a button that opens it large, and a small Report.
function quoteCard(f, open, report) {
  const words = wordCount(f.body);
  const problem = h('span', { role: 'alert', className: 'small' });
  const mark = h('span', { className: 'report-slot' });
  const paint = () => {
    const link = button('Report', attempt(problem, async () => { await report(f); paint(); }));
    link.className = 'text';
    mark.replaceChildren(f.reported_by_me ? h('span', { className: 'small', textContent: 'Reported' }) : link);
  };
  paint();
  const body = h('button', { type: 'button', className: 'quote', onclick: () => open(f, paint),
    ariaLabel: `Open message: ${f.body}`, textContent: f.body });
  mark.append(problem);
  const item = h('li', { className: 'bubble' }, body, mark);
  item.dataset.size = words < 6 ? 's' : words < 22 ? 'm' : 'l';
  return item;
}

// One dialog shows the clicked message large, with Report.
function zoomDialog(report) {
  const text = h('p', { className: 'zoom-text' });
  const problem = h('p', { role: 'alert', className: 'small' });
  const dialog = h('dialog', { className: 'zoom' });
  let current, repaint;
  const reportBtn = button('Report', attempt(problem, async () => {
    await report(current);
    repaint?.();
    sync();
  }), true);
  reportBtn.className = 'text';
  const sync = () => {
    reportBtn.disabled = current.reported_by_me;
    reportBtn.textContent = current.reported_by_me ? 'Reported' : 'Report';
  };
  dialog.append(text, problem, h('div', { className: 'row zoom-actions' }, button('Close', () => dialog.close(), true), reportBtn));
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  return {
    dialog,
    open(f, paint) { current = f; repaint = paint; text.textContent = f.body; problem.textContent = ''; sync(); dialog.showModal(); },
  };
}

export async function showFeedback(token, root, onSent) {
  const [list, sent] = await Promise.all([
    request(token, 'rest/v1/rpc/feedback_list', {}),
    request(token, 'rest/v1/rpc/i_sent_feedback', {}),
  ]);
  const report = async (f) => {
    await request(token, 'rest/v1/rpc/report_feedback', { item: f.id });
    f.reported_by_me = true;
  };
  const zoom = zoomDialog(report);
  const jump = button('Add your own', () => document.getElementById('feedback-form')?.scrollIntoView({ block: 'center' }), true);
  jump.className = 'text jump';
  const wall = h('section', { className: 'wall-section', ariaLabel: 'What the class said' },
    h('h2', { id: 'wall-h', textContent: 'What the class said' }),
    h('p', { className: 'small', textContent: list.length ? 'Anonymous, in no particular order. Tap a message to read it large.' : 'Nothing here yet.' }),
    sent ? null : jump,
    // The list is drawn in the order the database returns it (random).
    h('ul', { className: 'wall' }, ...list.map((f) => quoteCard(f, zoom.open, report))),
    zoom.dialog);
  root.replaceChildren(formCard(token, sent, () => showFeedback(token, root), onSent), wall);
}
