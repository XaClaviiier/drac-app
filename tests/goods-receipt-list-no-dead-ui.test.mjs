import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const list = readFileSync('src/pages/GoodsReceipt.tsx', 'utf8');

test('daftar Penerimaan Barang tidak memuat UI lama yang tersembunyi', () => {
  assert.doesNotMatch(list, /<div className="hidden">/, 'tabel lama tersembunyi dihapus');
  for (const dead of ['showModal', 'setViewing', 'openModal', 'openInvoicePreview', 'submitInvoice', 'invoiceForm', 'createQuickItem', 'verifyItem', 'handleReceive', 'handleDelete', 'DocumentTotals']) {
    assert.ok(!list.includes(dead), `${dead} tidak dipakai lagi`);
  }
  assert.ok(list.split('\n').length < 420, 'file daftar hanya berisi daftar');
});

test('daftar tetap membuka dokumen, penerimaan baru, cetak, dan pemetaan supplier', () => {
  assert.match(list, /navigate\(`\/receipts\/view\/\$\{encodeURIComponent\(r\.id\)\}`\)/);
  assert.match(list, /const openNewReceipt=.*navigate\('\/receipts\/new'\)/);
  assert.ok(list.includes('buildGoodsReceiptListPrintHtml('));
  assert.ok(list.includes('<ReceiptSupplierSelect'));
  assert.ok(list.includes("mode = 'receipt'"));
});
