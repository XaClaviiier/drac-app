import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const page = readFileSync(new URL('../src/pages/SimpleStockOpname.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/pages/SimpleStockOpname.css', import.meta.url), 'utf8');

test('Stok Opname memakai rail aksi standar dengan Simpan Draf di menu panah', () => {
  assert.match(page, /<AccurateFormActionRail/);
  assert.match(page, /onSelect:\(\)=>save\('draft'\)/);
  assert.match(page, /label:RAIL_SAVE_DRAFT_LABEL/);
  assert.match(page, /onClick:\(\)=>save\('apply'\)/);
  assert.doesNotMatch(page, /opname-rail|opname-save-split|saveMenuOpen/);
  assert.doesNotMatch(css, /\.opname-rail|\.opname-save/);
});
