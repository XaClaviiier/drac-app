import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadComponent } from './helpers/render-component.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const lib = 'src/lib/workOrderListFilter.ts';

test('rentang periode WO: custom satu tanggal, semua, dan bulan lalu', async () => {
  const workOrderPeriodRange = await loadComponent(lib, 'workOrderPeriodRange');
  const now = new Date(2026, 11, 10, 9, 0);
  assert.deepEqual(workOrderPeriodRange('custom', '2026-12-10', '2026-12-01', '', now), { from: '2026-12-01', to: '2026-12-01' });
  assert.deepEqual(workOrderPeriodRange('custom', '2026-12-10', '2026-12-01', '2026-12-05', now), { from: '2026-12-01', to: '2026-12-05' });
  assert.deepEqual(workOrderPeriodRange('all', '2026-12-10', '2026-12-01', '2026-12-05', now), { from: '', to: '' });
  assert.deepEqual(workOrderPeriodRange('lastMonth', '2026-12-10', '', '', now), { from: '2026-11-01', to: '2026-11-30' });
  assert.deepEqual(workOrderPeriodRange('7days', '2026-12-10', '', '', now), { from: '2026-12-04', to: '2026-12-10' });
});

const wo = (id, date, status, overrides = {}) => ({ id, woNumber: id, date, status, customerName: '', plateNumber: '', vehicleInfo: '', ...overrides });
const lookups = (overrides = {}) => ({ customersById: new Map(), contactsById: new Map(), attentionByWorkOrderId: new Map(), ...overrides });
const criteria = (overrides = {}) => ({ range: { from: '', to: '' }, searchTerm: '', status: '', attention: 'all', ...overrides });

test('daftar WO tersaring tanggal dan status aktif lalu terurut terbaru', async () => {
  const filterWorkOrderList = await loadComponent(lib, 'filterWorkOrderList');
  const rows = [wo('WO-1', '2026-12-01', 'Register'), wo('WO-3', '2026-12-05', 'Proses'), wo('WO-2', '2026-12-05', 'Selesai'), wo('WO-0', '2026-11-30', 'Proses')];
  const result = filterWorkOrderList(rows, criteria({ range: { from: '2026-12-01', to: '2026-12-31' }, status: 'active' }), lookups());
  assert.deepEqual(result.map(row => row.id), ['WO-3', 'WO-1']);
  const inactive = filterWorkOrderList(rows, criteria({ status: 'inactive' }), lookups());
  assert.deepEqual(inactive.map(row => row.id), ['WO-2']);
});

test('cari WO menemukan telepon kontak utama pelanggan tanpa peduli tanda baca', async () => {
  const filterWorkOrderList = await loadComponent(lib, 'filterWorkOrderList');
  const rows = [wo('WO-1', '2026-12-01', 'Register', { customerRefId: 'C1' }), wo('WO-2', '2026-12-01', 'Register', { plateNumber: 'DD 1234 XY' })];
  const found = lookups({
    customersById: new Map([['C1', { id: 'C1', primaryContactId: 'P1' }]]),
    contactsById: new Map([['P1', { id: 'P1', name: 'Andi', phone: '0811-222-333' }]]),
  });
  assert.deepEqual(filterWorkOrderList(rows, criteria({ searchTerm: '0811222' }), found).map(row => row.id), ['WO-1']);
  assert.deepEqual(filterWorkOrderList(rows, criteria({ searchTerm: 'dd1234' }), found).map(row => row.id), ['WO-2']);
});

test('filter perhatian: terlambat mencakup register dan proses', async () => {
  const filterWorkOrderList = await loadComponent(lib, 'filterWorkOrderList');
  const rows = [wo('A', '2026-12-01', 'Register'), wo('B', '2026-12-02', 'Proses'), wo('C', '2026-12-03', 'Selesai'), wo('D', '2026-12-04', 'Selesai')];
  const attention = lookups({ attentionByWorkOrderId: new Map([['A', { kind: 'register' }], ['B', { kind: 'process' }], ['C', { kind: 'invoice' }]]) });
  assert.deepEqual(filterWorkOrderList(rows, criteria({ attention: 'overdue' }), attention).map(row => row.id), ['B', 'A']);
  assert.deepEqual(filterWorkOrderList(rows, criteria({ attention: 'attention' }), attention).map(row => row.id), ['C', 'B', 'A']);
  assert.deepEqual(filterWorkOrderList(rows, criteria({ attention: 'invoice' }), attention).map(row => row.id), ['C']);
});

test('halaman WO memakai hook filter daftar', () => {
  const page = read('src/pages/WorkOrders.tsx');
  const hook = read('src/pages/work-orders/useWorkOrderListFilters.ts');
  assert.match(page, /useWorkOrderListFilters\(todayDate\)/);
  assert.match(page, /filterWorkOrderList\(branchScopedWorkOrders,/);
  assert.doesNotMatch(page, /useState<WorkOrderPeriod>/);
  assert.doesNotMatch(page, /const normalizeSearch/);
  assert.match(hook, /useState<WorkOrderPeriod>\('all'\)/);
  assert.match(hook, /const setWorkOrderFromDate = /);
});
