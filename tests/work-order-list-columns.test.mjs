import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadComponent, render } from './helpers/render-component.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const columnsModule = 'src/pages/work-orders/workOrderListColumns.ts';

test('kolom WO wajib selalu tampil dan kunci tak dikenal dibuang', async () => {
  const normalizeVisibleColumns = await loadComponent(columnsModule, 'normalizeVisibleColumns');
  assert.deepEqual(normalizeVisibleColumns(['customer', 'bogus']), ['number', 'date', 'customer', 'attention', 'actions']);
  assert.deepEqual(normalizeVisibleColumns(['total', 'number', 'total']), ['number', 'date', 'total', 'attention', 'actions']);
});

const row = (id, overrides = {}) => ({ id, woNumber: id, date: '2026-12-01', status: 'Register', total: 0, customerName: '', plateNumber: '', vehicleInfo: '', ...overrides });

test('urutan kolom WO: tanpa sortir tetap, perhatian dan total mengikuti arah', async () => {
  const sortWorkOrderRows = await loadComponent(columnsModule, 'sortWorkOrderRows');
  const rows = [row('A', { total: 300 }), row('B', { total: 100 }), row('C', { total: 200 })];
  const attention = new Map([['B', { kind: 'process' }], ['C', { kind: 'invoice' }]]);
  const label = status => status;
  assert.equal(sortWorkOrderRows(rows, null, attention, label), rows);
  assert.deepEqual(sortWorkOrderRows(rows, { key: 'total', direction: 'asc' }, attention, label).map(item => item.id), ['B', 'C', 'A']);
  assert.deepEqual(sortWorkOrderRows(rows, { key: 'attention', direction: 'desc' }, attention, label).map(item => item.id), ['B', 'C', 'A']);
  assert.deepEqual(rows.map(item => item.id), ['A', 'B', 'C'], 'larik asal tidak diubah');
});

test('pemilih kolom WO menandai kolom wajib dan kolom tampil', async () => {
  const WorkOrderColumnPicker = await loadComponent('src/pages/work-orders/WorkOrderColumnPicker.tsx');
  const noop = () => {};
  const closed = render(WorkOrderColumnPicker, { open: false, isColumnVisible: () => true, onToggleOpen: noop, onClose: noop, onToggleColumn: noop, onShowColumns: noop, onResetLayout: noop });
  assert.match(closed, /title="Pilih kolom"/);
  assert.doesNotMatch(closed, /Kolom Daftar WO/);
  const html = render(WorkOrderColumnPicker, { open: true, isColumnVisible: key => key !== 'services', onToggleOpen: noop, onClose: noop, onToggleColumn: noop, onShowColumns: noop, onResetLayout: noop });
  assert.match(html, /Kolom Daftar WO/);
  assert.equal((html.match(/>Wajib</g) || []).length, 4);
  assert.match(html, /<input type="checkbox"[^>]*>(?:(?!<input).)*Layanan/s);
  assert.doesNotMatch(html.match(/<input[^>]*>(?=<span>Layanan)/)?.[0] || '', /checked/);
  assert.match(html, /Reset Urutan &amp; Lebar/);
});

test('halaman WO memakai hook kolom dan pemilih kolom, tanpa toolbar lama tersembunyi', () => {
  const page = read('src/pages/WorkOrders.tsx');
  assert.match(page, /useWorkOrderListColumns\(/);
  assert.match(page, /<WorkOrderColumnPicker/);
  assert.match(page, /sortWorkOrderRows\(filteredWOs,/);
  assert.doesNotMatch(page, /hidden px-3 py-0\.5/);
  assert.doesNotMatch(page, /todayOnly|activeBranchOnly/);
  assert.doesNotMatch(page, /const WORK_ORDER_COLUMNS/);
  assert.doesNotMatch(page, /Kolom Daftar WO/);
});
