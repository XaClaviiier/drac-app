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
  assert.match(page, /<SearchableMultiSelect label="Kategori" allLabel="Semua kategori" values=\{categoryIds\}/);
  assert.match(page, /optionLabel=\{/);
  assert.doesNotMatch(page, /function ItemCategoryFilter/);
  assert.doesNotMatch(read('src/components/InventoryList.css'), /\.item-category-/);
});

test('Pelanggan filters several customer categories with the standard picker', () => {
  const page = read('src/pages/Customers.tsx');
  assert.match(page, /<SearchableMultiSelect label="Kategori" allLabel="Semua kategori" values=\{categoryFilters\} options=\{customerCategories\} onChange=\{setCategoryFilters\}/);
  assert.match(page, /categoryFilters\.some\(category => customer\.categories\?\.includes\(category\)\)/);
  assert.doesNotMatch(page, /Filter kategori pelanggan/);
});

test('empty option list says there are no categories yet instead of quoting an empty search', () => {
  const picker = read('src/components/SearchableMultiSelect.tsx');
  assert.match(picker, /keyword \? `Tidak ada \$\{label\.toLocaleLowerCase\('id-ID'\)\} “\$\{query\.trim\(\)\}”` : `Belum ada \$\{label\.toLocaleLowerCase\('id-ID'\)\}`/);
});

test('filter Merek di Barang & Jasa memakai standar yang sama dengan Kategori', () => {
  const page = read('src/pages/ItemsAndServices.tsx');
  assert.match(page, /<SearchableMultiSelect label="Merek" allLabel="Semua merek" values=\{filterBrands\}/);
  assert.match(page, /filterBrands\.length === 0 \|\| filterBrands\.includes\(item\.brand\)/);
  assert.doesNotMatch(page, /<select aria-label="Merek"/);
});

test('Barang & Jasa desktop: baris atas memakai Semua mobil dan baris HP tidak bocor ke desktop', () => {
  const page = read('src/pages/ItemsAndServices.tsx');
  const css = read('src/components/InventoryList.css');
  assert.match(page, /const primaryFilterFields = <>\s*\{carBrandFilter\}\s*<SearchableMultiSelect label="Kategori"/);
  // display:grid di luar media query mengalahkan utilitas Tailwind, jadi sembunyikan lewat CSS biasa.
  assert.match(css, /^\.item-phone-filters \{ display:none; \}/m);
  assert.match(css, /@media \(max-width:640px\) \{ \.item-phone-filters \{ display:grid;/);
});

test('panel Filter Barang & Jasa dikelompokkan dan level stok ada di dalamnya', () => {
  const page = read('src/pages/ItemsAndServices.tsx');
  const topRow = page.slice(page.indexOf('const primaryFilterFields'), page.indexOf('const stockHidden'));
  assert.doesNotMatch(topRow, /Level stok/);
  const groups = [...page.matchAll(/role="group" aria-label="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(groups, ['Stok dan barang', 'Kecocokan mobil']);
  // Dua kolom, label kecil di atas tiap isian seperti panel filter daftar lain.
  assert.match(read('src/components/InventoryList.css'), /\.item-filter-group \{ display:grid; grid-template-columns:repeat\(2,/);
  const panel = page.slice(page.indexOf('<InventoryListToolbar name="Barang & Jasa"'), page.indexOf('actions={<>', page.indexOf('<InventoryListToolbar name="Barang & Jasa"')));
  for (const label of ['>Level stok<', '<span>Merek barang</span>', '>Jenis<', '>Status<', '<span>Tipe mobil</span>', '<span>CC mesin</span>']) assert.ok(panel.includes(label), label);
  // Multi-pilih tidak dibungkus <label>, supaya klik teks label tidak menekan tombol hapus chip.
  assert.doesNotMatch(panel, /<label[^>]*>[^<]*<SearchableMultiSelect/);
  // Periode mengatur kolom, bukan menyaring: ada di menu kolom, tidak di panel filter.
  assert.doesNotMatch(panel, /Periode terjual/);
  assert.match(page, /item-column-period">Periode Terjual\/Terpakai<input[^>]*aria-label="Periode terjual \(hari\)"/);
  assert.match(panel, /applyLabel=\{`Tampilkan \$\{filteredItems\.length\.toLocaleString\('id-ID'\)\} hasil`\}/);
});
