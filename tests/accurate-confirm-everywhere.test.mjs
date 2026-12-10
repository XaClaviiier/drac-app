import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : /\.(tsx?|mts)$/.test(name) ? [path] : [];
});
const srcDir = new URL('src/', root).pathname.replace(/^\/([A-Za-z]:)/, '$1');

// Dialog konfirmasi bawaan browser tidak bergaya Accurate dan memblokir tab.
// Semua konfirmasi memakai askAccurateConfirmation dari src/hooks/useAccurateDialogs.tsx.
const NATIVE_CONFIRM = /\bwindow\.confirm\s*\(|(?<![\w.$])confirm\s*\(\s*[`'"]/;

test('tidak ada konfirmasi bawaan browser di aplikasi', () => {
  const offenders = walk(srcDir)
    .map((path) => ({ path, lines: readFileSync(path, 'utf8').split(/\r?\n/) }))
    .flatMap(({ path, lines }) => lines
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => NATIVE_CONFIRM.test(line))
      .map(({ index }) => `${path.slice(srcDir.length)}:${index + 1}`));
  assert.deepEqual(offenders, [], `masih memakai confirm bawaan:\n${offenders.join('\n')}`);
});

test('pesan konfirmasi multi-baris tetap terbaca di modal Accurate', () => {
  const dialogs = readFileSync(new URL('src/hooks/useAccurateDialogs.tsx', root), 'utf8');
  assert.match(dialogs, /<p className="whitespace-pre-line">\{dialog\?\.message\}<\/p>/);
});
