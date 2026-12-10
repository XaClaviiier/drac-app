import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadComponent, render } from './helpers/render-component.mjs';

const Toolbar = await loadComponent('src/components/AccountingListHeader.tsx', 'AccountingListToolbar');
const Tabs = await loadComponent('src/components/AccountingListHeader.tsx', 'AccountingModuleTabs');

const baseProps = {
  name: 'Jurnal Umum', noun: 'jurnal', busy: false, onCreate: () => {}, onRefresh: () => {}, onExport: () => {},
  columns: ['Nomor #'], columnOptions: ['Nomor #', 'Tanggal'], onColumnsChange: () => {},
  search: '', onSearch: () => {}, placeholder: 'Cari jurnal', count: 3, filters: null, filterCount: 0, clearFilters: () => {},
};

test('header akuntansi memakai toolbar daftar standar dengan urutan aksi baku', () => {
  const html = render(Toolbar, baseProps);
  assert.match(html, /inventory-list-toolbar/);
  const order = ['Tambah jurnal', 'Muat ulang', 'Impor jurnal', 'Ekspor jurnal', 'aria-label="Cetak"', 'Atur kolom Jurnal Umum', 'Cari Jurnal Umum', 'Jumlah hasil']
    .map(marker => html.indexOf(marker));
  assert.ok(order.every(index => index >= 0), 'semua kontrol tampil');
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'urutan: +, muat ulang, impor, ekspor, cetak, kolom, cari, jumlah');
  assert.match(html, /aria-label="Impor jurnal"[^>]*disabled/);
  assert.doesNotMatch(html, /Ketik dan \[Enter\]/, 'pencarian langsung, bukan submit Enter');
});

test('periode hanya tampil bila halaman memfilter tanggal', () => {
  assert.doesNotMatch(render(Toolbar, baseProps), /Tanggal awal/);
  const period = { from: '2026-12-01', to: '', onFrom: () => {}, onTo: () => {} };
  assert.match(render(Toolbar, { ...baseProps, period }), /Tanggal awal Jurnal Umum/);
});

test('tab daftar akuntansi memakai ikon List 20px seperti referensi', () => {
  const html = render(Tabs, { listActive: true, listLabel: 'Daftar jurnal', onList: () => {}, onHelp: () => {} });
  assert.match(html, /app-child-list-tab[^"]*"[^>]*aria-label="Daftar jurnal"[\s\S]*?width="20"/);
});

test('Akun Perkiraan dan Jurnal Umum tidak lagi memakai chip filter lama', () => {
  const coa = readFileSync(new URL('../src/pages/ChartOfAccounts.tsx', import.meta.url), 'utf8');
  const journal = readFileSync(new URL('../src/pages/GeneralJournal.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(coa, /coa-filter-picker|coa-outline/);
  assert.doesNotMatch(journal, /<JournalListFilters/);
  assert.match(coa, /primaryFilters=\{[\s\S]*?Saldo per tanggal/);
  assert.match(journal, /period=\{period\}/);
});
