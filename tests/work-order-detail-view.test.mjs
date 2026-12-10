import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadComponent, render } from './helpers/render-component.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const service = { id: 's-1', name: 'Isi Freon', code: 'JS-01', qty: 1, price: 350000 };
const baseWO = {
  id: 'wo-1', woNumber: 'WO-001', branchId: 'b-1', status: 'Register', customerName: 'BUDI', plateNumber: 'DD 1234 XY',
  vehicleInfo: 'AVANZA', date: '2026-12-10', transactionTime: '09:30:00', total: 350000, billingTreatment: 'normal',
  services: [service], description: 'AC tidak dingin', findings: '', notes: '',
};
const yes = () => true;
const noop = () => {};

const props = (wo, overrides = {}) => ({
  detailWO: wo,
  branchName: 'Makassar',
  statusColors: { Register: 'bg-blue-100 text-blue-800' },
  hasPermission: yes,
  canShowAdminRowActions: false,
  financialTimelineLoading: false,
  canShowProcessMenu: yes,
  canEditWorkOrderInActiveBranch: yes,
  canEditWorkResult: yes,
  isPackageMemberService: () => false,
  isPackageHeaderService: () => false,
  packageMembersAfterService: () => [],
  serviceReceiptName: line => line.name,
  serviceItemCode: line => line.code,
  serviceBarcodeOrCode: line => line.code,
  customerPhoneForWO: () => '0811',
  diagnosisMeasurementLabel: () => '',
  workOrderAuditTimeline: () => [{ at: '2026-12-10T09:30:00', title: 'WO diregister', description: 'Input Admin', tone: 'bg-blue-600' }],
  printWorkOrder: noop, openLinkedInvoice: noop, requestStartProcessing: noop, requestStatusChange: noop,
  openCompletionModal: noop, handleOpenInvoiceModal: noop, handleReopenCompletedWorkOrder: noop,
  openCustomerPayments: noop, setLostSalesFollowUp: noop, handleOpenModal: noop, closeDetailTab: noop,
  openLinkedItem: noop, openWorkResultEditor: noop, handleOpenDiagnosis: noop, setDetailWO: noop,
  ...overrides,
});

test('detail WO Register menampilkan kepala dokumen, baris layanan, catatan, dan timeline', async () => {
  const WorkOrderDetailView = await loadComponent('src/pages/work-orders/WorkOrderDetailView.tsx');
  const html = render(WorkOrderDetailView, props(baseWO));
  assert.match(html, /role="dialog"/);
  assert.match(html, />WO-001</);
  assert.match(html, /Cabang: <strong[^>]*>Makassar</);
  assert.match(html, /bg-blue-100 text-blue-800/);
  assert.match(html, />Isi Freon</);
  assert.match(html, /Rp 350\.000/);
  assert.match(html, /AC tidak dingin/);
  assert.match(html, /Total Estimasi \(1 item\)/);
  assert.match(html, />Timeline WO</);
  assert.match(html, /WO diregister/);
  assert.match(html, />Mulai Dikerjakan</);
  assert.match(html, /Setuju · Dikerjakan/);
});

test('detail WO menyembunyikan aksi yang tidak berlaku', async () => {
  const WorkOrderDetailView = await loadComponent('src/pages/work-orders/WorkOrderDetailView.tsx');
  const free = render(WorkOrderDetailView, props({ ...baseWO, total: 0 }));
  assert.doesNotMatch(free, /Setuju · Dikerjakan/, 'total Rp0 normal tidak boleh langsung diproses');
  const locked = render(WorkOrderDetailView, props(baseWO, { canEditWorkOrderInActiveBranch: () => false }));
  assert.doesNotMatch(locked, /Edit WO/);
  const closed = { ...baseWO, status: 'Closed' };
  assert.doesNotMatch(render(WorkOrderDetailView, props(closed)), /Koreksi Customer\/Kendaraan/);
  assert.match(render(WorkOrderDetailView, props(closed, { canShowAdminRowActions: true })), />Koreksi Customer\/Kendaraan</);
});

test('halaman WO memakai WorkOrderDetailView, bukan markup detail inline', () => {
  const page = read('src/pages/WorkOrders.tsx');
  assert.match(page, /import WorkOrderDetailView from '\.\/work-orders\/WorkOrderDetailView'/);
  assert.match(page, /\{detailWO && \(\s*<WorkOrderDetailView/);
  assert.doesNotMatch(page, /Setuju · Dikerjakan/);
  assert.doesNotMatch(page, /Total Estimasi \(\{detailWO/);
  assert.doesNotMatch(page, /const renderWorkOrderEventTitle/);
});
