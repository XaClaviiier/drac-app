import test from 'node:test';
import assert from 'node:assert/strict';
import { loadComponent, render } from './helpers/render-component.mjs';

const Toolbar = await loadComponent('src/components/InventoryList.tsx', 'InventoryListToolbar');

const baseProps = {
  name: 'Supplier', search: '', onSearch: () => {}, placeholder: 'Cari supplier', count: 2,
  filters: null, filterCount: 0, clearFilters: () => {}, actions: null,
};

test('toolbar daftar tanpa pengaturan kolom tidak menampilkan tombol kolom', () => {
  const html = render(Toolbar, baseProps);
  assert.doesNotMatch(html, /Atur kolom Supplier/);
  assert.match(html, /aria-label="Cari Supplier"/);
});

test('toolbar daftar dengan pengaturan kolom tetap menampilkan tombol kolom', () => {
  const html = render(Toolbar, { ...baseProps, columns: 'kolom' });
  assert.match(html, /aria-label="Atur kolom Supplier"/);
});

test('kotak cari dan jumlah selalu paling kanan, setelah alat dan tombol kolom', () => {
  const html = render(Toolbar, { ...baseProps, columns: 'kolom', tools: '<alat>' });
  const tools = html.indexOf('&lt;alat&gt;');
  const columns = html.indexOf('Atur kolom Supplier');
  const search = html.indexOf('Cari Supplier');
  const count = html.indexOf('Jumlah hasil');
  assert.ok(tools < columns && columns < search && search < count, 'urutan: alat, kolom, cari, jumlah');
});

test('banner galat Pembayaran Pelanggan tampil di bawah tab, sama dengan modul daftar lain', async () => {
  const { readFileSync } = await import('node:fs');
  const page = readFileSync('src/pages/CustomerPayments.tsx', 'utf8');
  const banner = page.indexOf('{!showForm && accountError && accountNotice}');
  assert.ok(banner > page.indexOf('</DocumentTabBar>'), 'banner setelah tab bar');
});

test('filter akuntansi lama (sebelum header standar) sudah dihapus', async () => {
  const { existsSync, readFileSync } = await import('node:fs');
  assert.equal(existsSync('src/components/JournalListFilters.tsx'), false);
  assert.doesNotMatch(readFileSync('src/components/Layout.tsx', 'utf8'), /coa-filter-|app-filter-picker/);
  assert.doesNotMatch(readFileSync('src/styles/workspace.css', 'utf8'), /app-filter-picker|app-(date|transaction|optional)-filter-menu/);
  const css = readFileSync('src/pages/ChartOfAccounts.css', 'utf8');
  for (const dead of ['coa-filter-picker', 'coa-filter-button', 'coa-filter-menu', 'coa-asof', 'coa-filters', 'coa-menu-anchor', 'coa-radio-menu', 'coa-type-filter-button', 'coa-type-menu', 'coa-type-option']) {
    assert.doesNotMatch(css, new RegExp(`\.${dead}(?![\w-])`), dead);
  }
});
