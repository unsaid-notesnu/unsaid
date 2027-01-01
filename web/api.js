// The few Supabase requests the site makes, with plain fetch so that there is
// no library to audit.
import { SUPABASE_URL, SUPABASE_KEY, EMAIL_DOMAIN } from './config.js';

export function signInUrl(returnTo) {
  const query = new URLSearchParams({
    provider: 'google',
    redirect_to: returnTo,
    hd: EMAIL_DOMAIN, // only a hint to Google; the database re-checks it
  });
  return `${SUPABASE_URL}/auth/v1/authorize?${query}`;
}

export const signIn = () => location.assign(signInUrl(location.origin + location.pathname));

// After sign-in, the login token (or an error) arrives after the # in the
// address. That part is never sent to the web host.
export function readRedirect(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  return {
    token: params.get('access_token'),
    refreshToken: params.get('refresh_token'),
    error: params.get('error_description'),
  };
}

// Tokens live in this tab only. Guarded because Node tests have no sessionStorage.
const tab = () => (typeof sessionStorage === 'undefined' ? null : sessionStorage);

export function forgetTokens() {
  tab().removeItem('token');
  tab().removeItem('refresh_token');
}

// The login token lasts about an hour. Trades the refresh token for a new
// one, so that a note being written is not lost to a sign-out. Both new
// tokens stay in this tab only. Returns false if that did not work.
let refreshing = null; // shared, so parallel 401s use the refresh token once
function refresh() {
  refreshing ??= doRefresh().finally(() => { refreshing = null; });
  return refreshing;
}

async function doRefresh() {
  const saved = tab()?.getItem('refresh_token');
  if (!saved) return false;
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: saved }),
    });
    if (!response.ok) return false;
    const fresh = await response.json();
    if (!fresh.access_token || !fresh.refresh_token) return false;
    tab().setItem('token', fresh.access_token);
    tab().setItem('refresh_token', fresh.refresh_token);
    return true;
  } catch {
    return false;
  }
}

export async function request(token, path, body, method = body ? 'POST' : 'GET') {
  let used;
  const send = () => fetch(`${SUPABASE_URL}/${path}`, {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      // Always the newest token, which may have been refreshed.
      Authorization: `Bearer ${used = tab()?.getItem('token') ?? token}`,
      'Content-Type': 'application/json',
    },
    body: body && JSON.stringify(body),
  });
  let response = await send();
  if (response.status === 401) {
    // Retry once if we refreshed, or if another request already stored a newer token.
    const ok = await refresh();
    if (ok || (tab()?.getItem('token') ?? token) !== used) response = await send();
  }
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    throw new Error(response.status === 401
      ? 'Your sign-in has expired. Copy anything you have typed, then sign out and sign in again.'
      : data?.message ?? data?.msg ?? 'Request failed');
  }
  return data;
}

// The database's clock, so a wrong clock on this device cannot change what
// stage the page believes it is. Falls back to the device clock.
export async function serverNow(token) {
  try {
    const at = Date.parse(await request(token, 'rest/v1/rpc/server_now', {}));
    return Number.isNaN(at) ? Date.now() : at;
  } catch {
    return Date.now();
  }
}

// Why join_class turns away an account on the class list. guest.js says it in words.
// Anyone else is refused before this, by college_only() in the database.
const REFUSALS = ['signups are closed'];

// Returns the signed-in member, joining first if they have not yet. Someone
// the class refuses comes back as { guest: true } instead.
export async function loadMember(token) {
  const { id, user_metadata: meta } = await request(token, 'auth/v1/user');
  const find = () => request(token, `rest/v1/users?select=id,display_name&id=eq.${id}`);
  let [member] = await find();
  if (!member) {
    try {
      await request(token, 'rest/v1/rpc/join_class', {});
    } catch (error) {
      if (!REFUSALS.includes(error.message)) throw error;
      return { id, display_name: meta?.full_name ?? meta?.name ?? '', guest: true };
    }
    [member] = await find();
  }
  // id is always the sign-in (auth) ID, which the device files its key under.
  return member && { ...member, id };
}
