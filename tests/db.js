// A throwaway Postgres (PGlite) with just enough of Supabase to run the
// migrations. All people here are made up.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';

const supabaseStub = `
  create role anon;
  create role authenticated;
  create role authenticator; -- what Supabase's API connects as
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
  create schema auth;
  create table auth.users (id uuid primary key);
  create table auth.identities (
    user_id uuid references auth.users on delete cascade,
    provider text, identity_data jsonb);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  create schema cron;
  -- Like pg_cron: scheduling a name that exists replaces that job.
  create table cron.job (jobname text primary key, schedule text, command text);
  create function cron.schedule(name text, schedule text, command text) returns bigint
    language sql as $$
      insert into cron.job values (name, schedule, command)
      on conflict (jobname) do update
        set schedule = excluded.schedule, command = excluded.command
      returning 1::bigint $$;
`;

export const PHASES = ['signups_open', 'writing_opens', 'writing_closes',
  'reveal_at', 'board_at', 'shutdown_at'];

export async function freshDb() {
  const db = new PGlite();
  await db.exec(supabaseStub);
  const dir = new URL('../supabase/migrations/', import.meta.url);
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(new URL(file, dir), 'utf8');
    // pg_cron is not available here; the stub above stands in for it.
    await db.exec(sql.replace('create extension if not exists pg_cron;', ''));
  }
  await db.exec(`insert into public.divisions values
    ('A', '00aaa001', '00aaa499'), ('B', '00aaa500', '00aaa999')`);
  await setPhase(db, 'signups_open');
  return db;
}

// Moves the schedule so that `phase` has just started.
export async function setPhase(db, phase) {
  const now = PHASES.indexOf(phase);
  const values = PHASES.map((name, i) =>
    `${name} = now() + interval '1 day' * ${i <= now ? i - now - 0.01 : i - now}`);
  await db.exec(`update public.settings set ${values.join(', ')}`);
}

// Runs a query the way the API would: as a signed-in member, or anonymously.
export async function as(db, uid, sql, params) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid ?? '']);
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}`);
  try {
    return (await db.query(sql, params)).rows;
  } finally {
    await db.exec('reset role');
  }
}

let nextRoll = 1;
export async function signIn(db, claims = {}) {
  const { rows: [{ id }] } = await db.query('select gen_random_uuid() as id');
  const roll = `00aaa${String(nextRoll++).padStart(3, '0')}`;
  await db.query('insert into auth.users values ($1)', [id]);
  await db.query(`insert into auth.identities values ($1, 'google', $2)`, [id, {
    email: `${roll}@nirmauni.ac.in`,
    email_verified: true,
    name: 'Made Up Student',
    custom_claims: { hd: 'nirmauni.ac.in' },
    ...claims,
  }]);
  return id;
}

export const bytes = (length, fill = 1) => new Uint8Array(length).fill(fill);

export async function member(db, claims) {
  const id = await signIn(db, claims);
  await as(db, id, 'select public.join_class()');
  await as(db, id, 'select public.set_keys($1, $2, $3, $4, $5)',
    [bytes(32), bytes(16), bytes(24), bytes(48), 'one two three']);
  return id;
}

export const send = (db, from, to, fill) =>
  as(db, from, 'select public.send_note($1, $2)', [to, bytes(1072, fill)]);
