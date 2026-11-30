import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSalesInvoicePrintHtml } from '../src/lib/salesInvoicePrint.ts';

const invoice = {
  company: { name: 'Perusahaan Contoh', address: 'Jl. Contoh 10', city: 'Makassar', province: 'Sulawesi Selatan', phone: '0411-00001' },
  branch: { name: 'Cabang Contoh', address: 'Jl. Cabang 20', phone: '0411-00002' },
  number: 'INV-CONTOH', date: '30/11/2026', customer: 'Pelanggan Contoh', vehicle: '',
  status: 'Belum Lunas', lines: [], subtotal: 0, discount: 0, total: 0, payment: 0,
};

test('faktur A4 memakai jalan, kota, provinsi dan telepon perusahaan untuk cetak dan pratinjau', () => {
  for (const draft of [true, false]) {
    const html = buildSalesInvoicePrintHtml({ ...invoice, draft }, 'a4');
    assert.match(html, /Jl\. Contoh 10<\/div><div class="contact">Makassar, Sulawesi Selatan<\/div><div class="contact">0411-00001/);
    assert.match(html, /class="heading">.*Cabang Contoh/);
    assert.doesNotMatch(html, /Jl\. Cabang 20|0411-00002/);
  }
});

test('alamat lama pada faktur A4 tidak mengulang kota yang sudah tertulis', () => {
  const company = { ...invoice.company, address: 'Jl. Contoh 10, Kota Makassar' };
  const html = buildSalesInvoicePrintHtml({ ...invoice, company }, 'a4');
  assert.equal(html.match(/Makassar/g)?.length, 1);
  assert.match(html, /<div class="contact">Sulawesi Selatan<\/div>/);
});

test('struk thermal memakai alamat dan telepon cabang transaksi', () => {
  const html = buildSalesInvoicePrintHtml(invoice, 'thermal80');
  assert.match(html, /Jl\. Cabang 20<\/div><div class="contact">0411-00002/);
  assert.doesNotMatch(html, /Jl\. Contoh 10|Makassar|Sulawesi Selatan|0411-00001/);
});
