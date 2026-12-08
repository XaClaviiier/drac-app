import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

async function loadBundled(path) {
  const result = await build({ entryPoints: [new URL(path, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], bundle: true, write: false, format: 'esm', platform: 'node' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
}
const { formatPurchaseRequestText, PURCHASE_REQUEST_TRANSITIONS, purchaseRequestStatusLabels, statusNeedsOrderPermission, availableTransitions } = await loadBundled('../src/lib/purchaseRequestText.ts');

const request = {
  id: 'R1', requestNumber: 'PR-D-202612-0001', branchId: 'A', branchName: 'Cabang Perintis',
  supplierId: 'S1', supplierName: 'PT Dingin', status: 'submitted', notes: 'Kirim\nsebelum Jumat',
  requestedBy: 'U1', requestedByName: 'Budi', requestedAt: '2026-12-08 09:15:00', orderedBy: null, orderedByName: null, orderedAt: null, closedAt: null,
  items: [
    { id: 'R1-001', itemId: 'I1', code: 'K-1', name: 'Kompresor "Denso"', unit: 'PCS', quantity: 3, receivedQuantity: 0, note: 'merk\nDenso' },
    { id: 'R1-002', itemId: 'I2', code: 'K-2', name: 'Freon R134a', unit: 'KG', quantity: 12, receivedQuantity: 0, note: '' },
  ],
};

test('share text lists number, branch, date, supplier, items and total on stable lines', () => {
  const text = formatPurchaseRequestText(request);
  assert.deepEqual(text.split('\n'), [
    '*PERMINTAAN BARANG*',
    'No: PR-D-202612-0001',
    'Cabang: Cabang Perintis',
    'Tanggal: 08/12/2026',
    'Supplier: PT Dingin',
    'Status: Diajukan',
    '',
    '1. K-1 · Kompresor "Denso" — 3 PCS (merk Denso)',
    '2. K-2 · Freon R134a — 12 KG',
    '',
    'Catatan: Kirim sebelum Jumat',
    'Total: 2 barang',
  ]);
});

test('share text omits absent supplier and notes, and survives an empty item list', () => {
  const lines = formatPurchaseRequestText({ ...request, supplierId: null, supplierName: null, notes: '', items: [] }).split('\n');
  assert.equal(lines.some(line => line.startsWith('Supplier:')), false);
  assert.equal(lines.some(line => line.startsWith('Catatan:')), false);
  assert.equal(lines.at(-1), 'Total: 0 barang');
});

test('status labels cover every status and order permission applies to ordered and received only', () => {
  assert.deepEqual(Object.keys(purchaseRequestStatusLabels).sort(), ['cancelled', 'draft', 'ordered', 'received', 'submitted']);
  assert.equal(statusNeedsOrderPermission('ordered'), true);
  assert.equal(statusNeedsOrderPermission('received'), true);
  assert.equal(statusNeedsOrderPermission('submitted'), false);
  assert.equal(statusNeedsOrderPermission('cancelled'), false);
});

test('available transitions follow the table and hide order-only steps without the permission', () => {
  assert.deepEqual(availableTransitions('draft', true), ['submitted', 'cancelled']);
  assert.deepEqual(availableTransitions('submitted', true), ['ordered', 'cancelled']);
  assert.deepEqual(availableTransitions('submitted', false), ['cancelled']);
  assert.deepEqual(availableTransitions('ordered', false), ['cancelled']);
  assert.deepEqual(availableTransitions('received', true), []);
  assert.deepEqual(availableTransitions('cancelled', true), []);
});

test('the TypeScript transition table matches the PHP one', () => {
  const php = readFileSync(new URL('../api/purchase-request.php', import.meta.url), 'utf8');
  const block = php.match(/const PURCHASE_REQUEST_TRANSITIONS = \[([\s\S]*?)\];/)[1];
  const fromPhp = {};
  for (const [, from, targets] of block.matchAll(/'(\w+)'\s*=>\s*\[([^\]]*)\]/g)) {
    fromPhp[from] = [...targets.matchAll(/'(\w+)'/g)].map(match => match[1]);
  }
  assert.deepEqual(PURCHASE_REQUEST_TRANSITIONS, fromPhp);
});
