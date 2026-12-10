import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadComponent, render } from './helpers/render-component.mjs';

// Merender komponen daftar WO yang sebenarnya (desktop: sel No. WO; HP: kartu ringkasan).
const WorkOrderDesktopTable = await loadComponent('src/pages/work-orders/WorkOrderDesktopTable.tsx');
const WorkOrderMobileList = await loadComponent('src/pages/work-orders/WorkOrderMobileList.tsx');

const wo = { id: 'WO-1', woNumber: 'WO-001', branchId: 'BR-1', status: 'Selesai', invoiceId: 'INV-1', invoiceNumber: 'C262027',
  date: '2026-09-25', customerName: 'Pelanggan', plateNumber: '', vehicleInfo: '', total: 100, services: [] };
const branches = [{ id: 'BR-1', name: 'CABANG PALU' }];
const paidInvoice = { id: 'INV-1', invoiceNumber: 'C262027', woId: 'WO-1', branchId: 'BR-1', total: 100, payment: 100, status: 'Lunas' };
const noop = () => {};
const identity = workOrder => ({ title: workOrder.customerName, picName: '', phone: '', driverName: '', driverPhone: '', showPic: false });
const shared = (workOrder, invoices) => ({
  workOrders: [workOrder], data: { branches, invoices }, statusColors: {}, attentionByWorkOrderId: new Map(),
  customerIdentityForWO: identity, hasPermission: () => true, canShowAdminRowActions: false, canEditWorkOrderInActiveBranch: () => true,
  openWorkOrderStandard: noop, handleOpenModal: noop, handleDelete: noop,
});

const renderDesktop = (workOrder = wo, invoices = []) => render(WorkOrderDesktopTable, {
  ...shared(workOrder, invoices), columns: ['number'],
  table: { isDesktop: true, order: ['number'], widths: { number: 190 }, sort: null, moveColumn: noop, toggleSort: noop, beginResize: noop, resetWidth: noop },
  openCustomerPayments: noop, handleOpenInvoiceModal: noop, shareWorkOrderToWhatsApp: noop,
});
const renderMobile = (workOrder = wo, invoices = []) => render(WorkOrderMobileList, shared(workOrder, invoices));
// Kepala kartu HP: nomor, tanggal, status, dan stempel (sebelum identitas pelanggan).
const mobileHeader = html => html.slice(0, html.indexOf('Pelanggan'));

test('desktop original number cell displays invoice once below branch', () => {
  const html = renderDesktop();
  assert.match(html, /Faktur C262027/);
  assert.ok(html.indexOf('PALU') < html.indexOf('Faktur C262027'));
  assert.equal(html.match(/C262027/g)?.length, 1);
  assert.doesNotMatch(renderDesktop({ ...wo, invoiceId: undefined, invoiceNumber: undefined }), /Faktur/);
});

test('desktop completed status has a LUNAS stamp only for confirmed fully paid invoice', () => {
  const html = renderDesktop(wo, [paidInvoice]);
  assert.match(html, />LUNAS</);
  assert.ok(html.indexOf('Selesai') < html.indexOf('LUNAS'));
  for (const invoices of [[], [{ ...paidInvoice, payment: 0 }], [{ ...paidInvoice, payment: 50 }], [{ ...paidInvoice, status: 'Belum Lunas' }], [{ ...paidInvoice, total: 0, payment: 0 }], [{ ...paidInvoice, status: 'Batal' }], [{ ...paidInvoice, branchId: 'BR-2' }], [{ ...paidInvoice, id: 'OTHER' }]]) {
    assert.doesNotMatch(renderDesktop(wo, invoices), />LUNAS</);
  }
  assert.doesNotMatch(renderDesktop({ ...wo, status: 'Closed' }, [paidInvoice]), />LUNAS</);
  assert.doesNotMatch(renderDesktop({ ...wo, status: 'Proses' }, [paidInvoice]), />LUNAS</);
});

test('mobile adds paid stamp below status without duplicating its existing invoice badge', () => {
  const html = mobileHeader(renderMobile(wo, [paidInvoice]));
  assert.match(html, />LUNAS</);
  assert.ok(html.indexOf('Selesai') < html.indexOf('LUNAS'));
  assert.doesNotMatch(mobileHeader(renderMobile(wo, [])), />LUNAS</);
  const card = renderMobile();
  assert.equal(card.match(/Faktur /g)?.length, 1);
  assert.match(card, /PALU<\/span><span class="rounded-full bg-emerald-100 px-2 py-0\.5 text-\[10px\] font-bold text-emerald-700">Faktur C262027/);
});

test('a Lost Sales source keeps its status badge after a linked return on both layouts', () => {
  for (const renderLayout of [renderDesktop, workOrder => mobileHeader(renderMobile(workOrder))]) {
    assert.match(renderLayout({ ...wo, status: 'Closed', continuedToWoId: 'WO-2' }, []), />Lost Sales</);
    assert.match(renderLayout({ ...wo, status: 'Register', continuedToWoId: 'WO-2' }, []), />Dilanjutkan</);
  }
});
