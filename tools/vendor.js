// Copies libsodium and the font, unchanged, from the locked npm packages
// into web/vendor/ so the site serves them itself and visitors' browsers never
// contact anyone else. Run by the deploy workflow.
import { copyFileSync, mkdirSync } from 'node:fs';

const target = new URL('../web/vendor/', import.meta.url);
mkdirSync(target, { recursive: true });
for (const path of [
  'libsodium-sumo/dist/modules-sumo/libsodium-sumo.js',
  'libsodium-wrappers-sumo/dist/modules-sumo/libsodium-wrappers.js',
  '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2',
]) {
  copyFileSync(new URL(`../node_modules/${path}`, import.meta.url),
    new URL(path.split('/').pop(), target));
}
