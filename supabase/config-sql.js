// Prints the SQL that copies config/ into the database. Safe to run again
// before launch:
//   node supabase/config-sql.js
// Roll numbers are lowercased because join_class compares them that way.
import { readFileSync } from 'node:fs';

const load = (name) =>
  JSON.parse(readFileSync(new URL(`../config/${name}`, import.meta.url)));
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;

export function configSql() {
  const { divisions } = load('divisions.json');
  const { exceptions } = load('exceptions.json');
  const roll = (value) => quote(value.toLowerCase());
  return [
    ...divisions.map((d) => `insert into public.divisions values (${quote(d.id)}, ${roll(d.rollFrom)}, ${roll(d.rollTo)}) on conflict (id) do update set roll_from = excluded.roll_from, roll_to = excluded.roll_to;`),
    ...exceptions.map((e) => `insert into public.exceptions values (${roll(e.roll)}, ${quote(e.division)}) on conflict (roll_number) do update set division = excluded.division;`),
  ].join('\n');
}

if (process.argv[1]?.endsWith('config-sql.js')) console.log(configSql());
