import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadComponent, render } from './helpers/render-component.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const noop = () => {};
const wo = {
  id: 'WO-1', woNumber: 'WO-001', branchId: 'BR-1', status: 'Proses', date: '2026-12-10', transactionTime: '09:30:00',
  customerName: 'BUDI', plateNumber: 'dd1234xy', vehicleInfo: 'TOYOTA - AVANZA', total: 350000, createdByName: 'Admin',
  description: 'AC tidak dingin', services: [{ id: 's1', name: 'Isi Freon', qty: 1, price: 350000 }],
  estimatedCompletionAt: '2026-12-10T12:00:00',
};
const data = { branches: [{ id: 'BR-1', name: 'CABANG PALU' }], invoices: [] };
const identity = () => ({ title: 'BUDI', picName: '', phone: '0811', driverName: '', driverPhone: '', showPic: false });
const shared = (overrides = {}) => ({
  data, statusColors: {}, attentionByWorkOrderId: new Map(), customerIdentityForWO: identity, hasPermission: () => true,
  canShowAdminRowActions: false, canEditWorkOrderInActiveBranch: () => true,
  openWorkOrderStandard: noop, handleOpenModal: noop, handleDelete: noop, ...overrides,
});
const columns = ['number', 'date', 'attention', 'customer', 'services', 'total', 'createdBy', 'actions'];
const table = { isDesktop: true, order: columns, widths: { number: 190, date: 155, customer: 330, services: 260, total: 150, attention: 180, createdBy: 165, actions: 150 }, sort: null,
  moveColumn: noop, toggleSort: noop, beginResize: noop, resetWidth: noop };
const desktopProps = (overrides = {}) => ({ ...shared(overrides), workOrders: [wo], columns, table,
  openCustomerPayments: noop, handleOpenInvoiceModal: noop, shareWorkOrderToWhatsApp: noop, ...overrides });

test('tabel desktop WO menampilkan sel per kolom, plat terformat, dan target selesai', async () => {
  const WorkOrderDesktopTable = await loadComponent('src/pages/work-orders/WorkOrderDesktopTable.tsx');
  const html = render(WorkOrderDesktopTable, desktopProps());
  assert.match(html, />WO-001</);
  assert.match(html, />PALU</);
  assert.match(html, /DD 1234 XY/);
  assert.match(html, /TOYOTA · AVANZA/);
  assert.match(html, /data-wo-estimated-deadline/);
  assert.match(html, /Isi Freon/);
  assert.match(html, /1 item layanan/);
  assert.match(html, /Rp 350\.000/);
  assert.match(html, /1 order kerja/);
  assert.match(html, /aria-label="Bagikan WO-001 ke WhatsApp"/);
  assert.doesNotMatch(html, /title="Edit"/, 'aksi admin hanya untuk admin');
  const admin = render(WorkOrderDesktopTable, desktopProps({ canShowAdminRowActions: true }));
  assert.match(admin, /title="Edit"/);
  assert.doesNotMatch(admin, /title="Hapus"/, 'WO Dikerjakan tidak bisa dihapus');
  assert.match(render(WorkOrderDesktopTable, desktopProps({ canShowAdminRowActions: true, workOrders: [{ ...wo, status: 'Register' }] })), /title="Hapus"/);
});

test('tabel desktop WO: kolom tersembunyi tidak dirender, perhatian tampil, daftar kosong', async () => {
  const WorkOrderDesktopTable = await loadComponent('src/pages/work-orders/WorkOrderDesktopTable.tsx');
  const attention = new Map([['WO-1', { kind: 'process', severity: 'critical', label: 'Dikerjakan Terlambat', description: 'Lewat target' }]]);
  const html = render(WorkOrderDesktopTable, desktopProps({ columns: ['number', 'attention', 'actions'], attentionByWorkOrderId: attention }));
  assert.doesNotMatch(html, /Isi Freon/);
  assert.match(html, /data-wo-attention-label="true">Dikerjakan Terlambat</);
  const empty = render(WorkOrderDesktopTable, desktopProps({ workOrders: [] }));
  assert.match(empty, /Tidak ada order kerja/);
  assert.doesNotMatch(empty, /<table/);
});

test('ringkasan HP WO menampilkan keluhan, layanan, cabang, dan aksi sesuai izin', async () => {
  const WorkOrderMobileList = await loadComponent('src/pages/work-orders/WorkOrderMobileList.tsx');
  const html = render(WorkOrderMobileList, { ...shared(), workOrders: [wo] });
  assert.match(html, /Keluhan:/);
  assert.match(html, /AC tidak dingin/);
  assert.match(html, /Isi Freon/);
  assert.match(html, />PALU</);
  assert.match(html, /aria-label="Buka WO-001"/);
  assert.doesNotMatch(html, /aria-label="Edit WO-001"/);
  assert.match(render(WorkOrderMobileList, { ...shared({ canShowAdminRowActions: true }), workOrders: [wo] }), /aria-label="Edit WO-001"/);
  assert.match(render(WorkOrderMobileList, { ...shared(), workOrders: [] }), /Tidak ada order kerja/);
});

test('halaman WO memakai komponen daftar desktop dan HP', () => {
  const page = read('src/pages/WorkOrders.tsx');
  assert.match(page, /<WorkOrderDesktopTable/);
  assert.match(page, /<WorkOrderMobileList/);
  assert.match(page, /workOrders=\{desktopWOs\}/);
  assert.match(page, /workOrders=\{filteredWOs\}/);
  assert.doesNotMatch(page, /Ringkasan WO mobile/);
  assert.doesNotMatch(page, /if \(key === 'number'\) return/);
  assert.doesNotMatch(page, /const WorkOrderCustomerVehicleIdentity/);
});
