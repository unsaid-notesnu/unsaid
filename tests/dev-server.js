// A practice copy of the site with made-up students, for this computer only:
//   npm run dev
// The pages in web/ talk to an in-memory database running the real
// migrations, not to Supabase. Everything resets when the server stops.
// The people and notes in it are in practice.js. `npm run dev -- 3300` uses
// another port. `npm run dev -- 3300 --phone` also lets a phone on the same
// Wi-Fi open it; anyone on that network could, so use it at home.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { as, PHASES } from './db.js';
import { createPractice, PASSPHRASE } from './practice.js';

const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', svg: 'image/svg+xml', jpg: 'image/jpeg' };

const MEANING = {
  before_signups: 'Nobody can join yet. A student on the class list who signs in sees rough signup counts and samples of each screen.',
  signups_open: 'Students can sign in and join. Keys can still be set or changed. Nobody can write yet.',
  writing_opens: 'Keys are frozen. Students can write one note to each person, in any division. Classmates have already written a few.',
  writing_closes: 'Writing is closed and sealed. Queued notes are shuffled into the notes table. Inboxes are still locked.',
  reveal_at: 'Inboxes are open. Recipients can read, hide and pin notes.',
  board_at: 'The board is live (members, and visitors view-only), and so are the class totals and feedback.',
  shutdown_at: 'All data would be deleted.',
};

// This computer's addresses on its own networks, for --phone.
const ownAddresses = () => Object.values(networkInterfaces()).flat()
  .filter((a) => a.family === 'IPv4' && !a.internal).map((a) => a.address);

// What the database holds right now, as totals. Never who received what.
async function devState(db, accounts, log) {
  const [settings] = (await db.query('select * from public.settings')).rows;
  const one = async (sql) => Number((await db.query(sql)).rows[0].n);
  const totals = {
    'students joined': await one('select count(*) n from public.users'),
    'students with keys': await one('select count(*) n from public.users where public_key is not null'),
    'students who have written': await one('select count(*) n from public.sent'),
    'notes waiting in the queue': await one('select count(*) n from public.note_queue'),
    'notes in the notes table': await one('select count(*) n from public.notes'),
    'pinned notes': await one('select count(*) n from public.pins'),
    'reports': await one('select count(*) n from public.reports'),
  };
  const people = [];
  for (const { name, hint, id } of accounts) {
    const [row] = (await db.query(
      `select u.division, u.public_key is not null as has_keys, u.key_code,
              coalesce(w.written, 0) as written
         from public.users u left join public.write_counts w on w.user_id = u.id
        where u.id = $1`, [id])).rows;
    people.push({ name, hint, id, joined: !!row, ...row });
  }
  const now = Date.now();
  const phases = ['before_signups', ...PHASES].map((name) => ({ name, at: settings[name === 'before_signups' ? 'signups_open' : name].toISOString(),
    passed: name === 'before_signups' ? true : settings[name].getTime() <= now, meaning: MEANING[name] }));
  const current = phases.filter((p) => p.passed).at(-1)?.name ?? 'before_signups';
  return { current, phases, totals, people, sealed: settings.writing_sealed, log };
}

function devPage(origin) {
  return `<!doctype html><meta charset="utf-8"><title>Practice site: what is going on</title>
<style>
  body { font: 15px/1.5 system-ui, sans-serif; max-width: 62rem; margin: 1.5rem auto; padding: 0 1rem; }
  h1 { margin-bottom: 0 } h2 { margin: 1.6rem 0 .4rem; font-size: 1.1rem }
  table { border-collapse: collapse; width: 100% } td, th { text-align: left; padding: .25rem .6rem; border-bottom: 1px solid #ddd }
  .now { background: #fff3b0; font-weight: 600 } .done { color: #777 } .bad { color: #b00020 } .ok { color: #1b6e2d }
  button { font: inherit; cursor: pointer } code { background: #f1f1f1; padding: 0 .25rem }
  .note { color: #555; font-size: .9rem }
</style>
<h1>Practice site</h1>
<p class="note">Made-up students, in-memory database running the real migrations. Refreshes every 2 seconds.
 <a href="/">Open the site</a> · <a href="/auth/v1/authorize">Practice sign-in</a></p>
<h2>Stage: <span id="current">…</span></h2>
<p id="meaning"></p>
<table id="phases"></table>
<p class="note">Going back to signups or writing starts over with fresh students, so sign in again from the list below.</p>
<h2>Practice students</h2>
<p class="note">When the site asks for a passphrase, type <code>${PASSPHRASE}</code>. Dummy Bilal has not signed up, so signing in there during signups gives you a new one.</p>
<table id="people"></table>
<h2>What the database holds (totals only)</h2>
<table id="totals"></table>
<p class="note">Notes in the queue have no sender link. Once writing closes the queue empties into the notes table in random order.</p>
<h2>Requests the site just made</h2>
<table id="log"></table>
<script>
const $ = (id) => document.getElementById(id);
const cell = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
const fill = (table, head, rows) => {
  const tr = document.createElement('tr');
  (head || []).forEach((h) => tr.append(cell('th', h)));
  table.replaceChildren(...(head ? [tr] : []), ...rows);
};
const row = (cells, cls) => { const tr = document.createElement('tr'); if (cls) tr.className = cls;
  cells.forEach((c) => tr.append(c instanceof Node ? c : cell('td', c))); return tr; };

async function move(phase) {
  await fetch('/dev?phase=' + phase);
  refresh();
}
async function refresh() {
  const s = await (await fetch('/dev/state')).json();
  $('current').textContent = s.current + (s.sealed ? ' (writing sealed)' : '');
  $('meaning').textContent = (s.phases.find((p) => p.name === s.current) || {}).meaning || '';
  fill($('phases'), ['Stage', 'Starts (your time)', 'What happens', ''], s.phases.map((p) => {
    const td = document.createElement('td');
    const b = cell('button', p.name === s.current ? 'you are here' : 'jump here');
    b.disabled = p.name === s.current; b.onclick = () => move(p.name); td.append(b);
    return row([p.name, new Date(p.at).toLocaleString(), p.meaning, td],
      p.name === s.current ? 'now' : p.passed ? 'done' : '');
  }));
  fill($('totals'), null, Object.entries(s.totals).map(([k, v]) => row([k, String(v)])));
  fill($('people'), ['Student', 'Division', 'Joined', 'Keys set', 'Key code', 'Notes written', ''], s.people.map((p) => {
    const td = document.createElement('td');
    const a = cell('a', 'sign in as'); a.href = '${origin}/#access_token=' + p.id; td.append(a);
    return row([p.name + ' (' + p.hint + ')', p.division || '-', cell('td', p.joined ? 'yes' : 'no', p.joined ? 'ok' : 'bad'),
      p.has_keys ? 'yes' : 'no', p.key_code || '-', String(p.written ?? 0), td]);
  }));
  fill($('log'), ['Time', 'Who', 'Request', 'Result'], s.log.map((l) =>
    row([l.at, l.who, l.call, cell('td', String(l.status), l.status < 300 ? 'ok' : 'bad')])));
}
refresh(); setInterval(refresh, 2000);
</script>`;
}

// ---- Standing in for Supabase's API ----

// Supabase sends bytes as text, in both directions.
const toText = (v) => (v instanceof Uint8Array ? `\\x${Buffer.from(v).toString('hex')}` : v);
const fromText = (v) => {
  if (typeof v === 'string' && /^\\x([0-9a-f]{2})+$/.test(v)) return Buffer.from(v.slice(2), 'hex');
  return Array.isArray(v) ? JSON.stringify(v) : v;
};
const plain = (rows) => rows.map((row) =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [k, toText(v)])));

// Names go into SQL as they are, so only plain ones are let through.
const safe = (name) => {
  if (!/^[a-z_]+$/.test(name)) throw new Error(`The practice site does not understand "${name}".`);
  return name;
};

// Runs one request from web/ as the signed-in student, so the real grants and
// RLS policies decide. Covers only the kinds of request web/ makes. Returns
// undefined when there is nothing to send back.
async function rest(db, token, method, url, body) {
  const path = url.pathname.slice('/rest/v1/'.length);
  await as(db, token, 'select public.college_only()'); // the real API calls this first

  if (path.startsWith('rpc/')) {
    const name = safe(path.slice(4));
    const args = Object.entries(body || {});
    const { rows: [kind] } = await db.query(
      `select proretset as many, prorettype = 'void'::regtype as nothing
         from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`, [name]);
    if (!kind) throw new Error(`There is no function called ${name}.`);
    const rows = plain(await as(db, token,
      `select * from public.${name}(${args.map(([k], i) => `${safe(k)} => $${i + 1}`)})`,
      args.map(([, v]) => fromText(v))));
    if (kind.nothing) return undefined;
    if (!kind.many) return rows[0][name];
    return rows.length && name in rows[0] ? rows.map((r) => r[name]) : rows;
  }

  const table = safe(path);
  const where = [];
  const values = [];
  for (const [column, test] of url.searchParams) {
    if (column === 'select' || column === 'order') continue;
    if (test === 'not.is.null') where.push(`${safe(column)} is not null`);
    else if (test.startsWith('eq.')) where.push(`${safe(column)} = $${values.push(test.slice(3))}`);
    else throw new Error(`The practice site does not understand "${test}".`);
  }
  const filter = where.length ? ` where ${where.join(' and ')}` : '';

  if (method === 'PATCH') {
    const set = Object.entries(body).map(([k, v]) => `${safe(k)} = $${values.push(v)}`);
    await as(db, token, `update public.${table} set ${set}${filter}`, values);
    return undefined;
  }
  if (method !== 'GET') throw new Error(`The practice site does not understand ${method} ${table}.`);

  const wanted = url.searchParams.get('select');
  const columns = wanted === '*' ? '*' : wanted.split(',').map(safe).join(', ');
  const order = url.searchParams.get('order')?.split(',').map((part) => {
    const [column, way] = part.split('.');
    return safe(column) + (way === 'desc' ? ' desc' : '');
  });
  return plain(await as(db, token,
    `select ${columns} from public.${table}${filter}${order ? ` order by ${order.join(', ')}` : ''}`, values));
}

export async function startDevServer(port = 3000, { phone = false } = {}) {
  const practice = await createPractice();
  const log = []; // the last requests the site made, newest first

  // The database has one connection, so requests take turns.
  let turn = Promise.resolve();
  const inTurn = (work) => {
    const result = turn.then(work);
    turn = result.catch(() => {});
    return result;
  };

  const server = createServer(async (req, res) => {
    // The address you typed, if it is one of ours, so the page may connect back.
    const known = ['127.0.0.1', 'localhost', ...(phone ? ownAddresses() : [])].map((a) => `${a}:${server.address().port}`);
    const host = known.includes(req.headers.host) ? req.headers.host : known[0];
    const origin = `http://${host}`;
    const url = new URL(req.url, origin);
    const token = req.headers.authorization?.replace('Bearer ', '');
    const reply = (status, body, type = 'application/json') => {
      if (/^\/(rest|auth)\//.test(url.pathname)) {
        const who = practice.accounts.find((a) => a.id === token)?.name ?? 'nobody signed in';
        log.unshift({ at: new Date().toISOString().slice(11, 19), who, status,
          call: `${req.method} ${url.pathname.replace('/rest/v1/', '')}` });
        log.length = Math.min(log.length, 40);
      }
      res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8` });
      res.end(body);
    };
    const json = (body, status = 200) => reply(status, JSON.stringify(body));

    let sent = '';
    for await (const chunk of req) sent += chunk;
    const body = sent && JSON.parse(sent);

    try {
      if (url.pathname.startsWith('/rest/v1/')) {
        const result = await inTurn(() => rest(practice.db, token === 'practice' ? null : token, req.method, url, body));
        return result === undefined ? reply(204) : json(result);
      }
      if (url.pathname === '/auth/v1/user') return json({ id: token });
      if (url.pathname === '/auth/v1/logout') return reply(204);

      // The frozen keys. The real file is published when writing opens.
      if (url.pathname === '/keys.json') {
        const rows = await inTurn(() => as(practice.db, null, 'select * from public.public_keys()'));
        return rows.length ? json(Object.fromEntries(rows.map((r) => [r.member_id, toText(r.public_key)]))) : reply(404, '{}');
      }

      // Stands in for Google: pick who to sign in as.
      if (url.pathname === '/auth/v1/authorize') {
        const links = practice.accounts.map(({ name, hint, id }) =>
          `<li><a href="${origin}/#access_token=${id}">${name}</a> (${hint})</li>`);
        return reply(200, `<h1>Practice sign-in</h1><ul>${links.join('')}</ul>
          <p>Passphrase, when asked: <code>${PASSPHRASE}</code></p>
          <p><a href="/dev">Change the stage</a></p>`, 'text/html');
      }

      // Live facts for the /dev page. Totals and the practice students only.
      if (url.pathname === '/dev/state') {
        return json(await inTurn(() => devState(practice.db, practice.accounts, log)));
      }

      // Moves the schedule, to try each stage without waiting for it.
      if (url.pathname === '/dev') {
        const phase = url.searchParams.get('phase');
        if (phase === 'before_signups' || PHASES.includes(phase)) await inTurn(() => practice.move(phase));
        return reply(200, devPage(origin), 'text/html');
      }

      // The real site files, pointed at this server instead of Supabase.
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      if (!/^[\w-]+(\/[\w-]+)*\.(html|js|css|woff2|svg|jpg)$/.test(file)) return reply(404, '{}');
      const path = new URL(`../web/${file}`, import.meta.url);
      const type = TYPES[file.split('.').pop()];
      if (/\.(woff2|svg|jpg)$/.test(file)) return reply(200, readFileSync(path), type);
      let text = readFileSync(path, 'utf8');
      if (file === 'config.js') {
        text = `export const SUPABASE_URL = '${origin}';\nexport const SUPABASE_KEY = 'practice';\nexport const BUILD = 'practice';\n`;
      }
      if (file === 'index.html') {
        text = text.replace(/connect-src [^;]+;/, "connect-src 'self';");
      }
      reply(200, text, type);
    } catch (error) {
      if (error.code === 'ENOENT') return reply(404, '{}');
      json({ message: error.message }, 400);
    }
  });

  await new Promise((resolve, reject) => server.once('error', reject).listen(port, phone ? '0.0.0.0' : '127.0.0.1', resolve));
  return server;
}

if (process.argv[1]?.endsWith('dev-server.js')) {
  const port = Number(process.argv[2]) || 3000;
  const phone = process.argv.includes('--phone');
  try {
    await startDevServer(port, { phone });
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    console.error(`Port ${port} is already in use, perhaps by another practice site. Stop it, or run: npm run dev -- ${port + 1}`);
    process.exit(1);
  }
  console.log(`Stages and students: http://127.0.0.1:${port}/dev\nSite:                http://127.0.0.1:${port}`);
  if (phone) console.log(`On your phone (same Wi-Fi), try: ${ownAddresses().map((a) => `http://${a}:${port}/dev`).join('  ')}`);
}
