// Supabase's API refuses any DELETE or UPDATE with no WHERE clause, even inside
// a function a signed-in student calls (the pg-safeupdate extension). The
// in-memory test database does not have that rule, so only this test catches
// it: it reads every function's definition and checks each DELETE/UPDATE has a
// WHERE. close_writing and shut_down are exempt: only cron runs them,
// as the database owner, and they must clear whole tables.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../supabase/migrations/', import.meta.url);
const functions = new Map(); // name -> latest definition
for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
  const sql = readFileSync(new URL(file, dir), 'utf8');
  for (const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+public\.(\w+)\s*\(([\s\S]*?)\$\$;/gi)) {
    functions.set(m[1], { body: m[0], file });
  }
}
const CRON_ONLY = new Set(['close_writing', 'shut_down']);

export function unfiltered(body) {
  const found = [];
  const re = /(?<!do\s)\b(delete\s+from|update)\s+([\s\S]*?)(?=returning|;|\$\$)/gi;
  for (const m of body.replace(/--.*$/gm, '').matchAll(re)) {
    if (!/\bwhere\b/i.test(m[2])) found.push(m[0].replace(/\s+/g, ' ').slice(0, 80));
  }
  return found;
}

test('every function a student can call filters its deletes and updates', () => {
  assert.ok(functions.size > 20);
  for (const [name, { body, file }] of functions) {
    if (CRON_ONLY.has(name)) continue;
    assert.deepEqual(unfiltered(body), [], `${name} (${file}) has a DELETE or UPDATE with no WHERE`);
  }
});

test('the check does catch a whole-table delete', () => {
  assert.equal(unfiltered('with old as (delete from public.note_queue returning *) insert').length, 1);
  assert.equal(unfiltered('delete from public.note_queue where id is not null returning *').length, 0);
});
