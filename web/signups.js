// How many people have joined, roughly. No names: with few people joined, a
// list would tell a reader who could have written to them. The database rounds
// every number down to a multiple of 10 before sending it
// (supabase/migrations/0003_join_and_keys.sql).
import { request } from './api.js';
import { totalText } from './total.js';

const REFRESH_MS = 30_000;

// 0 arrives for anything under 10.
export const vague = (n) => (n < 10 ? 'fewer than 10' : `${n}+`);

// Under the countdown on Home, for anyone signed in. (Without a sign-in only
// the total can be read: total.js.) Nothing is shown while the total is under
// 10. It stays fresh while Home is on screen; a failure keeps what is there.
export async function showJoined(token) {
  const total = document.getElementById('joined-total');
  const divisions = document.getElementById('joined-divisions');
  const load = async () => {
    const [all, rows] = await Promise.all([
      request(token, 'rest/v1/rpc/signup_total', {}),
      request(token, 'rest/v1/rpc/signup_counts', {}),
    ]);
    total.hidden = divisions.hidden = !all;
    total.textContent = totalText(all);
    divisions.textContent = rows.map((r) => `${r.division}: ${vague(r.joined)}`).join(', ');
  };
  setInterval(() => {
    if (!total.closest('#landing').hidden && !document.hidden) load().catch(() => {});
  }, REFRESH_MS);
  await load().catch(() => {});
}
