// Writes keys.json, the public keys frozen when writing opens. Run by
// .github/workflows/keys.yml. No names: only random member IDs and keys.
// It never overwrites an existing list.
import { existsSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { SUPABASE_URL, SUPABASE_KEY } from '../web/config.js';

export async function writeKeys(path) {
  if (existsSync(path)) return 'already published';
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/public_keys`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!response.ok) throw new Error(`public_keys: ${response.status}`);
  const rows = await response.json();
  if (!rows.length) return 'nothing to publish yet';
  const keys = Object.fromEntries(rows.map((r) => [r.member_id, r.public_key]));
  writeFileSync(path, `${JSON.stringify(keys, null, 1)}\n`);
  return `published ${rows.length} keys`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  console.log(await writeKeys(new URL('../keys.json', import.meta.url)));
}
