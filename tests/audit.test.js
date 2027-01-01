// docs/AUDIT.md points at lines of code. This catches a reference that has
// gone stale: a missing file, a blank line, or a "test" line that is no test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('every line AUDIT.md points at exists and is not blank or a lone bracket', () => {
  let file;
  let seen = 0;
  for (const row of read('docs/AUDIT.md').split('\n').filter((line) => line.startsWith('|'))) {
    // `path:12` names a file; a bare `:34` after it is the same file.
    for (const [, path, number] of row.matchAll(/`((?:web|tests|supabase|tools|docs)\/[\w/.-]+)?(?::(\d+))?`/g)) {
      file = path ?? file;
      const lines = read(file).split('\n');
      if (!number) continue;
      const line = lines[number - 1] ?? '';
      assert.match(line, /\w{2}/, `${file}:${number}`);
      if (file.startsWith('tests/')) assert.match(line, /^test\(/, `${file}:${number}`);
      seen++;
    }
  }
  assert.ok(seen > 100);
});
