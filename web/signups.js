// How many people have joined, roughly. No names: with few people joined, a
// list would tell a reader who could have written to them. The database rounds
// the number down to a multiple of 10 before sending it
// (supabase/migrations/0003_join_and_keys.sql).
import { request } from './api.js';
import { totalText } from './total.js';

const REFRESH_MS = 30_000;

// Under the countdown on Home, for anyone signed in. Nothing is shown while the
// total is under 10. It stays fresh while Home is on screen; a failure keeps
// what is there.
export async function showJoined(token) {
  const total = document.getElementById('joined-total');
  const load = async () => {
    const all = await request(token, 'rest/v1/rpc/signup_total', {});
    total.hidden = !all;
    total.textContent = totalText(all);
  };
  setInterval(() => {
    if (!total.closest('#landing').hidden && !document.hidden) load().catch(() => {});
  }, REFRESH_MS);
  await load().catch(() => {});
}
