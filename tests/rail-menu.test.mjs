import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const loadTs = async path => {
  const code = transformSync(read(path), { loader: 'ts', format: 'esm', target: 'es2022' }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};
const { hasEnabledOption, menuKeyTarget } = await loadTs('src/lib/railMenu.ts');
const onSelect = () => {};

test('panah rail aktif hanya bila ada minimal satu pilihan aktif', () => {
  assert.equal(hasEnabledOption(undefined), false);
  assert.equal(hasEnabledOption([]), false);
  assert.equal(hasEnabledOption([{ label: 'Simpan', onSelect, disabled: true }]), false);
  assert.equal(hasEnabledOption([{ label: 'Simpan', onSelect, disabled: true }, { label: 'Simpan Draf', onSelect }]), true);
});

test('navigasi keyboard menu berputar dan melewati pilihan nonaktif', () => {
  assert.equal(menuKeyTarget(0, 'ArrowDown', [false, false]), 1);
  assert.equal(menuKeyTarget(1, 'ArrowDown', [false, false]), 0);
  assert.equal(menuKeyTarget(0, 'ArrowDown', [false, true, false]), 2);
  assert.equal(menuKeyTarget(0, 'ArrowUp', [false, true, false]), 2);
  assert.equal(menuKeyTarget(2, 'Home', [true, false, false]), 1);
  assert.equal(menuKeyTarget(0, 'End', [false, false, true]), 1);
  assert.equal(menuKeyTarget(0, 'Tab', [false]), null);
  assert.equal(menuKeyTarget(0, 'ArrowDown', [true, true]), null);
});
