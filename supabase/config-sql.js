// Prints the SQL that copies config/ and web/config.js into the database. Safe
// to run again before launch:
//   node supabase/config-sql.js
// Roll numbers are lowercased because join_class compares them that way.
import { readFileSync } from 'node:fs';
import { SCHEDULE, EMAIL_DOMAIN, ROLL_PATTERN } from '../web/config.js';

// The settings columns, in the order of SCHEDULE.
const TIMES = ['signups_open', 'writing_opens', 'writing_closes',
  'reveal_at', 'board_at', 'shutdown_at'];

const load = (name) =>
  JSON.parse(readFileSync(new URL(`../config/${name}`, import.meta.url)));
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;

export function configSql() {
  const { divisions } = load('divisions.json');
  const { exceptions } = load('exceptions.json');
  const roll = (value) => quote(value.toLowerCase());
  return [
    `update public.settings set ${TIMES.map((t, i) => `${t} = ${quote(SCHEDULE[i][1])}`).join(', ')}, email_domain = ${quote(EMAIL_DOMAIN.toLowerCase())}, roll_pattern = ${quote(ROLL_PATTERN)} where id;`,
    ...divisions.map((d) => `insert into public.divisions values (${quote(d.id)}, ${roll(d.rollFrom)}, ${roll(d.rollTo)}) on conflict (id) do update set roll_from = excluded.roll_from, roll_to = excluded.roll_to;`),
    ...exceptions.map((e) => `insert into public.exceptions values (${roll(e.roll)}, ${quote(e.division)}) on conflict (roll_number) do update set division = excluded.division;`),
  ].join('\n');
}

if (process.argv[1]?.endsWith('config-sql.js')) console.log(configSql());
