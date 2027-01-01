// Rules 8 and 9, and the sign-in requests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { signInUrl, readRedirect, loadMember, request, serverNow } from '../web/api.js';
import { SUPABASE_URL, EMAIL_DOMAIN } from '../web/config.js';
import { configSql } from '../supabase/config-sql.js';
import { SCHEDULE } from '../web/landing.js';
import { rememberKey, keyChanged } from '../web/remember.js';
import { checkOwnKey } from '../web/member.js';

const web = new URL('../web/', import.meta.url);
const sources = readdirSync(web, { recursive: true })
  .filter((f) => /\.(js|html|css)$/.test(f))
  .filter((f) => !f.startsWith('vendor')) // libsodium, checked by the lockfile
  .map((f) => [f, readFileSync(new URL(f.replaceAll('\\', '/'), web), 'utf8')]);

// Node has no localStorage or sessionStorage. Returns what is stored.
function fakeStorage(t, name, entries = []) {
  const stored = new Map(entries);
  globalThis[name] = {
    getItem: (k) => stored.get(k) ?? null,
    setItem: (k, v) => stored.set(k, v),
  };
  t.after(() => delete globalThis[name]);
  return stored;
}

test('the site never renders values as HTML or keeps data on disk', () => {
  for (const [file, text] of sources) {
    assert.doesNotMatch(text,
      /innerHTML|outerHTML|insertAdjacentHTML|document\.write|indexedDB/, file);
    // Two files may each remember one thing: the member's own public key, and
    // the word "dark".
    if (!['remember.js', 'theme.js'].includes(file)) assert.doesNotMatch(text, /localStorage/, file);
  }
});

test('only public keys are remembered, and a changed one is noticed', (t) => {
  const stored = fakeStorage(t, 'localStorage');
  assert.equal(keyChanged('m', 'first', 'id-1'), false);
  assert.equal(keyChanged('m', 'first', 'id-1'), false);
  assert.equal(keyChanged('m', 'second', 'id-1'), true);
  assert.equal(keyChanged('m', 'second', 'id-1'), true); // until the member accepts it
  assert.equal(keyChanged('m', 'first', 'id-2'), true); // same key, other member ID
  rememberKey('m', 'second', 'id-1');
  assert.equal(keyChanged('m', 'second', 'id-1'), false);

  // Every caller files a public key under the sign-in ID, never member_id.
  const calls = sources.filter(([f]) => f !== 'remember.js')
    .flatMap(([file, text]) => [...text.matchAll(/(?:rememberKey|keyChanged)\(([^,()]+), ([^,()]+), ([^)]*)\)/g)]
      .map(([, id, value, member]) => [file, id, value, member]));
  assert.ok(calls.length >= 3);
  for (const [file, id, value, member] of calls) {
    assert.equal(id, 'myId', file);
    assert.match(value, /^(key\.public_key|publicKey)$/, file);
    assert.match(member, /^(key|mine)\.member_id$/, file);
  }
});

function fakeSite(t, { key, published }) {
  const stored = fakeStorage(t, 'localStorage');
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url === 'keys.json') {
      return published() ? Response.json(published()) : new Response('', { status: 404 });
    }
    assert.ok(url.endsWith('/rest/v1/rpc/my_key'), url);
    return Response.json([key()]);
  });
  return stored;
}

test('your own key is checked against this device and keys.json', async (t) => {
  let key = { member_id: 'member-1', public_key: '\\x01' };
  let published = null;
  const stored = fakeSite(t, { key: () => key, published: () => published });
  const check = async () => {
    const { changed, unpublished } = await checkOwnKey('token', 'auth-1');
    return { changed, unpublished };
  };

  assert.deepEqual(await check(), { changed: false, unpublished: false });
  // Filed under the sign-in ID; only the public key and member ID are kept.
  assert.deepEqual([...stored], [['public-key:auth-1',
    JSON.stringify({ publicKey: '\\x01', memberId: 'member-1' })]]);

  // A database that swaps the member ID alone is caught...
  key = { member_id: 'member-2', public_key: '\\x01' };
  assert.deepEqual(await check(), { changed: true, unpublished: false });
  // ...and so is one that swaps both to a planted keys.json entry.
  key = { member_id: 'member-2', public_key: '\\x02' };
  published = { 'member-2': '\\x02', 'member-1': '\\x01' };
  assert.deepEqual(await check(), { changed: true, unpublished: false });
  // Even if the planted entry is the only thing that matches, the entry for
  // the member ID this device remembers must still hold the remembered key.
  published = { 'member-2': '\\x02', 'member-1': '\\x07' };
  assert.deepEqual(await check(), { changed: true, unpublished: true });
  published = null;

  key = { member_id: 'member-1', public_key: '\\x01' };
  published = { 'member-1': '\\x01' };
  assert.deepEqual(await check(), { changed: false, unpublished: false });
  published = { 'member-1': '\\x09' };
  assert.deepEqual(await check(), { changed: false, unpublished: true });
  published = {};
  assert.deepEqual(await check(), { changed: false, unpublished: true });

  // No keys yet: nothing to compare, and nothing is stored.
  key = { member_id: 'member-1', public_key: null };
  stored.clear();
  assert.deepEqual(await check(), { changed: false, unpublished: false });
  assert.equal(stored.size, 0);
});

test('the key check runs on every signed-in visit, before any stage is drawn', () => {
  const [, code] = sources.find(([file]) => file === 'member.js');
  const body = code.slice(code.indexOf('export async function showMember'));
  const check = body.indexOf('checkOwnKey(token, myId)');
  assert.ok(check > 0);
  // Only the "everything deleted" screen comes first.
  const branches = [...body.matchAll(/if \(now === '(\w+)'\)/g)];
  for (const m of branches) {
    if (m[1] !== 'over') assert.ok(m.index > check, m[1]);
  }
  assert.ok(branches.some((m) => m[1] === 'signup'));
  // The warnings live outside every stage's own section of the page.
  const [, page] = sources.find(([file]) => file === 'index.html');
  const signup = page.slice(page.indexOf('<div id="signup"'));
  for (const id of ['key-warning', 'published-warning']) {
    assert.ok(page.includes(`id="${id}"`), id);
    assert.ok(!signup.includes(`id="${id}"`), id);
  }
});

test('the landing page says the same as PRIVACY.md about matching notes to senders', () => {
  const privacy = readFileSync(new URL('../docs/PRIVACY.md', import.meta.url), 'utf8');
  const [, page] = sources.find(([file]) => file === 'index.html');
  const notProtected = page.slice(page.indexOf('<h3>Not protected</h3>'));
  for (const text of [privacy.replace(/\s+/g, ' '), notProtected]) {
    assert.match(text, /watches the database as notes (are sent|arrive), or compares copies taken between sends, can match a note to its sender/);
    assert.match(text, /swap a classmate's key while writing is open and read the notes sealed to it\. Comparing the key code next to their name with the code they wrote down at signup catches this\./);
    assert.match(text, /Signatures and pinned text are not checked: a determined person could fake either\./);
  }
});

test('an expired sign-in is refreshed once, with the new token used from then on', async (t) => {
  const stored = fakeStorage(t, 'sessionStorage');
  stored.set('token', 'old');
  stored.set('refresh_token', 'r1');
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    seen.push([url.slice(SUPABASE_URL.length + 1), options.headers.Authorization, options.body]);
    if (url.includes('grant_type=refresh_token')) {
      return Response.json({ access_token: 'new', refresh_token: 'r2' });
    }
    return options.headers.Authorization === 'Bearer new'
      ? Response.json([{ ok: 1 }]) : new Response('{}', { status: 401 });
  });
  assert.deepEqual(await request('old', 'rest/v1/things'), [{ ok: 1 }]);
  assert.equal(stored.get('token'), 'new');
  assert.equal(stored.get('refresh_token'), 'r2');
  assert.deepEqual(seen.map((s) => s[0]), ['rest/v1/things',
    'auth/v1/token?grant_type=refresh_token', 'rest/v1/things']);
  assert.equal(seen[1][2], JSON.stringify({ refresh_token: 'r1' }));
  await request('old', 'rest/v1/things'); // the newest token wins over the one passed in
  assert.equal(seen.at(-1)[1], 'Bearer new');
});

test('when the refresh fails, the message says what to do', async (t) => {
  const stored = fakeStorage(t, 'sessionStorage', [['token', 'old'], ['refresh_token', 'bad']]);
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 401 }));
  await assert.rejects(request('old', 'rest/v1/things'),
    /Copy anything you have typed, then sign out and sign in again\./);
  stored.clear(); // no refresh token at all
  await assert.rejects(request('old', 'rest/v1/things'), /sign out and sign in again/);
});

test('stage uses the database clock, and falls back to the device clock', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json('2031-01-01T00:00:00+00:00'));
  assert.equal(await serverNow('t'), Date.parse('2031-01-01T00:00:00Z'));
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 404 }));
  assert.ok(Math.abs(await serverNow('t') - Date.now()) < 5000);
});

test('the site loads nothing from a third party', () => {
  for (const [file, source] of sources) {
    // A link the visitor chooses to click loads nothing.
    // Nor does the SVG namespace (dom.js icon): it is a name, never fetched.
    const text = source.replace(/<a href="[^"]*" rel="noreferrer">/g, '')
      .replaceAll("'http://www.w3.org/2000/svg'", '')
      // The repository address: only ever the target of a link.
      .replaceAll(/'https:\/\/github\.com\/[\w.-]+\/[\w.-]+'/g, '');
    for (const url of text.match(/https?:\/\/[^\s'"`;]+/g) ?? []) {
      assert.ok(url.startsWith(SUPABASE_URL), `${file}: ${url}`);
    }
  }
});

test('sign-in goes to Google and reads the token from the fragment', () => {
  const url = new URL(signInUrl('https://example.test/app/'));
  assert.equal(url.searchParams.get('provider'), 'google');
  assert.equal(url.searchParams.get('redirect_to'), 'https://example.test/app/');
  assert.deepEqual(readRedirect('#access_token=abc&refresh_token=def'),
    { token: 'abc', refreshToken: 'def', error: null });
  assert.equal(readRedirect('#error_description=No+access').error, 'No access');
});

test('join_class is called only for someone who has not joined', async (t) => {
  for (const joined of [true, false]) {
    let member = joined;
    const calls = [];
    t.mock.method(globalThis, 'fetch', async (url) => {
      const path = url.slice(SUPABASE_URL.length + 1);
      calls.push(path.split('?')[0]);
      if (path === 'auth/v1/user') return Response.json({ id: 'x' });
      if (path === 'rest/v1/rpc/join_class') {
        member = true;
        return new Response(null, { status: 204 });
      }
      return Response.json(member ? [{ display_name: 'Made Up' }] : []);
    });
    assert.equal((await loadMember('t')).display_name, 'Made Up');
    assert.equal(calls.includes('rest/v1/rpc/join_class'), !joined);
  }
});

test('the database gets the schedule and domain in config.js, and every stage is filled in on the pages', () => {
  const sql = configSql();
  for (const [, at] of SCHEDULE) assert.ok(sql.includes(`'${at}'`), at);
  assert.ok(sql.includes(`email_domain = '${EMAIL_DOMAIN}'`));
  const page = readFileSync(new URL('index.html', web), 'utf8');
  for (const i of SCHEDULE.keys()) assert.ok(page.includes(`<time data-when="${i}">`), `stage ${i}`);
  // The security policy allows the project in config.js and no other.
  assert.ok(page.includes(`connect-src 'self' ${SUPABASE_URL};`));
});

test('the landing page demo cannot send what is typed', () => {
  const [, code] = sources.find(([file]) => file === 'landing.js');
  assert.doesNotMatch(code,
    /fetch|XMLHttpRequest|sendBeacon|WebSocket|Storage|location|api\.js/);
});

test('parallel requests that all get 401 share one refresh', async (t) => {
  const stored = fakeStorage(t, 'sessionStorage', [['token', 'old'], ['refresh_token', 'r1']]);
  let refreshCalls = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.includes('grant_type=refresh_token')) {
      refreshCalls++;
      await new Promise((r) => setTimeout(r, 10));
      return Response.json({ access_token: 'new', refresh_token: 'r2' });
    }
    return options.headers.Authorization === 'Bearer new'
      ? Response.json([{ ok: 1 }]) : new Response('{}', { status: 401 });
  });
  const results = await Promise.all([request('old', 'rest/v1/a'), request('old', 'rest/v1/b')]);
  assert.deepEqual(results, [[{ ok: 1 }], [{ ok: 1 }]]);
  assert.equal(refreshCalls, 1);
});
