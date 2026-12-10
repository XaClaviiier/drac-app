import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createElement } from 'react';
import { loadComponent, render } from './helpers/render-component.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const noop = () => {};
const filters = (overrides = {}) => ({
  searchTerm: 'dd1234', setSearchTerm: noop, dateFrom: '2026-12-01', dateTo: '2026-12-05', setWorkOrderFromDate: noop, setWorkOrderToDate: noop,
  filterStatus: '', setFilterStatus: noop, filterAttention: 'all', setFilterAttention: noop, periodFilter: 'custom', activeFilterCount: 0, ...overrides,
});
const props = (overrides = {}) => ({
  filters: filters(), resetWorkOrderFilters: noop, hasPermission: () => true, openNewRegistration: noop, handleRefresh: noop, isLoading: false,
  desktopWOs: [{ id: 'WO-1', woNumber: 'WO-001', customerName: 'BUDI' }], printWorkOrder: noop, workOrderCount: 7,
  columnPicker: createElement('span', { 'data-column-picker-slot': '' }), ...overrides,
});

test('toolbar daftar WO menampilkan pencarian, rentang tanggal, jumlah, dan slot pemilih kolom', async () => {
  const Toolbar = await loadComponent('src/pages/work-orders/WorkOrderListToolbar.tsx');
  const html = render(Toolbar, props());
  assert.match(html, /value="dd1234"/);
  assert.match(html, /2026-12-01 s\.d\. 2026-12-05/);
  assert.match(html, />7</);
  assert.match(html, /data-column-picker-slot/);
  assert.match(html, /WO-001 · BUDI/);
  assert.doesNotMatch(html, /Filter Order Kerja/, 'panel filter tertutup saat awal');
  assert.doesNotMatch(html, /aria-label="Clear Filter"/);
});

test('toolbar daftar WO: tombol baru sesuai izin, hitungan filter aktif, refresh saat memuat', async () => {
  const Toolbar = await loadComponent('src/pages/work-orders/WorkOrderListToolbar.tsx');
  const noCreate = render(Toolbar, props({ hasPermission: permission => permission !== 'wo:create' }));
  assert.doesNotMatch(noCreate, /bg-blue-800 text-white/);
  assert.match(render(Toolbar, props()), /bg-blue-800 text-white/);
  const active = render(Toolbar, props({ filters: filters({ filterStatus: 'Proses', activeFilterCount: 1 }) }));
  assert.match(active, /aria-label="Clear Filter"/);
  assert.match(active, /rounded-full bg-blue-600 px-1\.5 py-0\.5 text-\[10px\] leading-none text-white">1</);
  assert.match(render(Toolbar, props({ isLoading: true })), /animate-spin/);
});

test('halaman WO memakai WorkOrderListToolbar', () => {
  const page = read('src/pages/WorkOrders.tsx');
  assert.match(page, /<WorkOrderListToolbar/);
  assert.match(page, /columnPicker=\{\s*<WorkOrderColumnPicker/);
  assert.doesNotMatch(page, /Filter Order Kerja/);
  assert.doesNotMatch(page, /showFilterPanel/);
});
