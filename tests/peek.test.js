// The eye button beside passphrase boxes: it only flips the box between masked
// and plain, and it stores nothing (rule 3: the passphrase never leaves the
// browser, and nothing keeps it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const web = (file) => readFileSync(new URL(`../web/${file}`, import.meta.url), 'utf8');

test('the eye button only changes the box type and stores nothing', () => {
  const peek = web('peek.js');
  assert.match(peek, /input\.type = hidden \? 'password' : 'text'/);
  assert.doesNotMatch(peek, /localStorage|sessionStorage|fetch\(|indexedDB|\.value/);
});

test('no page uses a character that phones draw as an emoji', () => {
  const files = readdirSync(new URL('../web/', import.meta.url)).filter((f) => /\.(js|css|html)$/.test(f));
  for (const file of files) {
    assert.doesNotMatch(web(file), /[\u2600-\u27bf\u{1F000}-\u{1FAFF}]|\\27[01]\d|\\u\{1F/u, file);
  }
});

test('the unlock box and the retype box both have the eye', () => {
  assert.match(web('inbox.js'), /peek\(passphrase\)/);
  assert.match(web('signup.js'), /peek\(el\('retype'\)\)/);
});
