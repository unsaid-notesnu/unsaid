// The public landing page's one live line: how many people have joined. One
// plain request, once, with no sign-in. The database returns a single number
// (supabase/migrations/0003_join_and_keys.sql, signup_total), never
// names or divisions, and rounded down to a multiple of 10. Any failure hides the line. Kept out of landing.js,
// which makes no requests (tests/web.test.js).
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { SCHEDULE } from './landing.js';

export async function joinedTotal() {
  if (Date.now() < Date.parse(SCHEDULE[0][1])) return null; // signups not open yet
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/signup_total`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!response.ok) return null;
  const total = await response.json();
  return Number.isInteger(total) && total >= 0 ? total : null;
}

// The database rounds down to a multiple of 10 (13 joined arrives as 10), so
// the page says "10+". Below 10 it arrives as 0 and nothing is shown.
export const totalText = (n) => `${n}+ people have already signed up`;

// Asked once per visit, however many places show it.
let once;
export function showTotalIn(line) {
  once ??= joinedTotal().catch(() => null);
  once.then((n) => {
    if (!n) return; // null (not open, or failed) or 0 (fewer than 10)
    line.textContent = totalText(n);
    line.hidden = false;
  });
}

if (globalThis.document) showTotalIn(document.getElementById('joined-total'));
