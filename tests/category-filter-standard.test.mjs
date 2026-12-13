import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Standar filter kategori: kotak multi-pilih yang bisa dicari, chip biru, kaca pembesar di kanan.
test('SearchableMultiSelect carries its own styles and can show labels for id values', () => {
  const picker = read('src/components/SearchableMultiSelect.tsx');
  assert.match(picker, /import '\.\/SearchableMultiSelect\.css';/);
  assert.match(picker, /optionLabel\?: \(value: string\) => string/);
  assert.match(read('src/components/SearchableMultiSelect.css'), /\.searchable-multi-chip\s*\{[^}]*background:#2563eb/);
  assert.doesNotMatch(read('src/pages/InventoryReports.css'), /\.searchable-multi/, 'gaya tidak lagi tinggal di CSS satu halaman');
});

test('Barang & Jasa uses the standard category picker instead of its own dropdown', () => {
  const page = read('src/pages/ItemsAndServices.tsx');
  assert.match(page, /<SearchableMultiSelect label="Kategori" allLabel="Semua Kategori" values=\{categoryIds\}/);
  assert.match(page, /optionLabel=\{/);
  assert.doesNotMatch(page, /function ItemCategoryFilter/);
  assert.doesNotMatch(read('src/components/InventoryList.css'), /\.item-category-/);
});

test('Pelanggan filters several customer categories with the standard picker', () => {
  const page = read('src/pages/Customers.tsx');
  assert.match(page, /<SearchableMultiSelect label="Kategori" allLabel="Semua Kategori" values=\{categoryFilters\} options=\{customerCategories\} onChange=\{setCategoryFilters\}/);
  assert.match(page, /categoryFilters\.some\(category => customer\.categories\?\.includes\(category\)\)/);
  assert.doesNotMatch(page, /Filter kategori pelanggan/);
});

test('empty option list says there are no categories yet instead of quoting an empty search', () => {
  const picker = read('src/components/SearchableMultiSelect.tsx');
  assert.match(picker, /keyword \? `Tidak ada \$\{label\.toLocaleLowerCase\('id-ID'\)\} “\$\{query\.trim\(\)\}”` : `Belum ada \$\{label\.toLocaleLowerCase\('id-ID'\)\}`/);
});

test('filter Merek di Barang & Jasa dipilih dari teks dan tampil sebagai chip', () => {
  const page = read('src/pages/ItemsAndServices.tsx');
  assert.match(page, /<FilterOptionRow label="Merek"[^\n]*selected=\{filterBrands\}/);
  assert.match(page, /filterBrands\.length === 0 \|\| filterBrands\.includes\(item\.brand\)/);
  assert.match(page, /filterBrands\.map\(brand => \(\{ label: brand, onRemove:/);
});
