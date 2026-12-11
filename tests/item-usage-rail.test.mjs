import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const page = readFileSync(new URL('../src/pages/ItemUsages.tsx', import.meta.url), 'utf8');

test('Pemakaian Barang: ikon Simpan memposting, Simpan Draf lewat panah', () => {
  assert.match(page, /onClick: \(\) => void saveAndPost\(\)/);
  assert.match(page, /onSelect: \(\) => void saveDraft\(\)/);
  assert.match(page, /label: RAIL_SAVE_DRAFT_LABEL/);
  // Draf lama: simpan dulu, lalu posting lewat konfirmasi dengan revisi terbaru.
  assert.match(page, /if \(await saveDraft\(\)\) setConfirmation\('post'\)/);
  assert.match(page, /if \(!form\.id\) \{ await saveDraft\(true\); return; \}/);
});

test('Pemakaian Barang: tombol simpan/posting di badan form dihapus, Ubah Draf tetap', () => {
  assert.doesNotMatch(page, />Simpan Draft<|Simpan &amp; Posting|<Check size=\{16\}\/> Posting</);
  assert.match(page, /> Ubah Draf</);
});
