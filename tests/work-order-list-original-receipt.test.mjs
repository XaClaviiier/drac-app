import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadComponent, render } from './helpers/render-component.mjs';

// Nomor nota asli (nota fisik) harus terlihat di daftar WO desktop dan HP bila WO sudah punya faktur.
const WorkOrderDesktopTable = await loadComponent('src/pages/work-orders/WorkOrderDesktopTable.tsx');
const WorkOrderMobileList = await loadComponent('src/pages/work-orders/WorkOrderMobileList.tsx');

const wo = { id: 'WO-1', woNumber: 'WO-001', branchId: 'BR-1', status: 'Selesai', invoiceId: 'INV-1', invoiceNumber: 'C262027',
  date: '2026-12-20', customerName: 'Pelanggan', plateNumber: '', vehicleInfo: '', total: 100, services: [] };
const branches = [{ id: 'BR-1', name: 'CABANG PALU' }];
const invoice = (extra = {}) => ({ id: 'INV-1', invoiceNumber: 'C262027', woId: 'WO-1', branchId: 'BR-1', total: 100, payment: 0,
  status: 'Belum Lunas', createdAt: '2026-12-20 09:00:00', ...extra });
const noop = () => {};
const identity = workOrder => ({ title: workOrder.customerName, picName: '', phone: '', driverName: '', driverPhone: '', showPic: false });
const shared = (workOrder, invoices, saveInvoiceReceipt) => ({
  saveInvoiceReceipt,
  workOrders: [workOrder], data: { branches, invoices }, statusColors: {}, attentionByWorkOrderId: new Map(),
  customerIdentityForWO: identity, hasPermission: () => true, canShowAdminRowActions: false, canEditWorkOrderInActiveBranch: () => true,
  openWorkOrderStandard: noop, handleOpenModal: noop, handleDelete: noop,
});
const renderDesktop = (invoices, workOrder = wo, save) => render(WorkOrderDesktopTable, {
  ...shared(workOrder, invoices, save), columns: ['number'],
  table: { isDesktop: true, order: ['number'], widths: { number: 190 }, sort: null, moveColumn: noop, toggleSort: noop, beginResize: noop, resetWidth: noop },
  openCustomerPayments: noop, handleOpenInvoiceModal: noop, shareWorkOrderToWhatsApp: noop,
});
const renderMobile = (invoices, workOrder = wo, save) => render(WorkOrderMobileList, shared(workOrder, invoices, save));

for (const [name, draw] of [['desktop', renderDesktop], ['mobile', renderMobile]]) {
  test(`${name} list shows the original receipt number of the invoice`, () => {
    const html = draw([invoice({ manualReceiptNumber: 'A-7788' })]);
    assert.match(html, /Nota A-7788/);
    assert.doesNotMatch(html, /Nota asli belum diisi/);
  });

  test(`${name} list warns when a new invoice has no original receipt number`, () => {
    assert.match(draw([invoice()]), /Nota asli belum diisi/);
  });

  test(`${name} list does not warn for old invoices, missing invoices or work orders without invoice`, () => {
    assert.doesNotMatch(draw([invoice({ createdAt: '2026-11-01 09:00:00' })]), /Nota asli belum diisi/);
    assert.doesNotMatch(draw([]), /Nota asli belum diisi/, 'invoice hidden from this user must not look unfilled');
    assert.doesNotMatch(draw([invoice()], { ...wo, invoiceId: undefined, invoiceNumber: undefined }), /Nota asli belum diisi/);
  });
}

for (const [name, draw] of [['desktop', renderDesktop], ['mobile', renderMobile]]) {
  test(`${name} list lets a user with invoice edit permission fill the number in place`, () => {
    const html = draw([invoice()], wo, async () => {});
    assert.match(html, /<button[^>]*>Nota asli belum diisi · Isi<\/button>/);
  });

  test(`${name} list only warns, with no fill button, without the permission`, () => {
    const html = draw([invoice()], wo, undefined);
    assert.match(html, /Nota asli belum diisi/);
    assert.doesNotMatch(html, /· Isi/);
  });
}

test('the desktop fill control is not nested inside the row button', () => {
  const html = renderDesktop([invoice()], wo, async () => {});
  const rowButton = html.slice(html.indexOf('<button'), html.indexOf('</button>'));
  assert.doesNotMatch(rowButton, /Nota asli belum diisi/);
});
