import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readWorkOrderSources } from './helpers/work-order-sources.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('panel Sub Total / Diskon / Total memakai satu komponen DocumentTotals', () => {
  const component = read('src/components/document/DocumentTotals.tsx');
  const workOrders = readWorkOrderSources();
  const invoice = read('src/pages/SalesInvoice.tsx');

  assert.match(component, />Sub Total</);
  assert.match(component, />Diskon</);
  assert.match(component, />Total</);
  assert.match(component, /grid-cols-3 divide-x divide-gray-300 border border-gray-400 bg-white/);

  assert.equal((workOrders.match(/<DocumentTotals\b/g) || []).length, 1);
  assert.equal((invoice.match(/<DocumentTotals\b/g) || []).length, 3);
  for (const page of [workOrders, invoice]) {
    assert.doesNotMatch(page, /grid-cols-3 divide-x divide-gray-300/, 'markup panel total tidak lagi disalin di halaman');
  }
  assert.match(workOrders, /<DocumentTotals\s+data-wo-total-summary/);
  assert.match(invoice, /<DocumentTotals\s+data-invoice-total-summary/);
  assert.match(invoice, /<DocumentTotals\s+data-invoice-view-total-summary/);
});

test('Faktur Pembelian dan faktur dari Penerimaan memakai DocumentTotals dengan kolom pajak', () => {
  const component = read('src/components/document/DocumentTotals.tsx');
  const purchase = read('src/pages/PurchaseInvoices.tsx');
  const receipt = read('src/pages/GoodsReceipt.tsx');

  assert.match(component, /onTaxChange/);
  assert.match(component, />Pajak \/ PPN</);
  assert.match(component, /sm:grid-cols-4/, 'empat kolom bila pajak ditampilkan');

  assert.match(purchase, /<DocumentTotals\s+data-purchase-invoice-total-summary[^\n]*subtotal=\{subtotal\}[^\n]*tax=\{form\.tax\}[^\n]*total=\{total\}/);
  assert.match(receipt, /<DocumentTotals\s+data-receipt-invoice-total-summary[^\n]*subtotal=\{invSubtotal\}[^\n]*tax=\{invoiceForm\.tax\}[^\n]*total=\{invTotal\}/);
  for (const page of [purchase, receipt]) {
    assert.doesNotMatch(page, /<span className="text-gray-600">Diskon Faktur<\/span>/, 'panel total lama tidak disalin lagi');
  }
});

const renderTotals = async props => {
  const { buildSync } = await import('esbuild');
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const bundle = buildSync({
    entryPoints: [new URL('../src/components/document/DocumentTotals.tsx', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')],
    bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime'],
  });
  const code = bundle.outputFiles[0].text.replace(/from "react\/jsx-runtime"/g, `from ${JSON.stringify(import.meta.resolve('react/jsx-runtime'))}`);
  const { default: DocumentTotals } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  return renderToStaticMarkup(createElement(DocumentTotals, props));
};

test('DocumentTotals tanpa pajak merender tiga kolom dan diskon baca-saja', async () => {
  const html = await renderTotals({ subtotal: 200000, discount: 50000, total: 150000, 'data-x': '' });
  assert.match(html, /grid-cols-3/);
  assert.doesNotMatch(html, /Pajak/);
  assert.doesNotMatch(html, /<input/);
  assert.match(html, /25%/);
  assert.match(html, /Rp 150\.000/);
  assert.match(html, /data-x=""/);
});

test('DocumentTotals dengan pajak merender empat kolom dan dua isian uang', async () => {
  const noop = () => {};
  const html = await renderTotals({ subtotal: 1000000, discount: 0, total: 1110000, tax: 110000, onDiscountChange: noop, onTaxChange: noop });
  assert.match(html, /sm:grid-cols-4/);
  assert.equal((html.match(/<input/g) || []).length, 2);
  assert.match(html, /aria-label="Pajak \/ PPN \(Rp\)"/);
  assert.match(html, /value="110\.000"/);
  assert.match(html, /Rp 1\.110\.000/);
});
