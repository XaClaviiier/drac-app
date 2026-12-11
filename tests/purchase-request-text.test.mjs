import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

async function loadBundled(path) {
  const result = await build({ entryPoints: [new URL(path, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], bundle: true, write: false, format: 'esm', platform: 'node' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
}
const { formatPurchaseRequestText, PURCHASE_REQUEST_TRANSITIONS, purchaseRequestStatusLabels, availableTransitions } = await loadBundled('../src/lib/purchaseRequestText.ts');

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
    '*ORDER BARANG*',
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

test('status labels: legacy ordered reads as Diajukan, partial as Diterima Sebagian, closed as Ditutup', () => {
  assert.deepEqual(purchaseRequestStatusLabels, { draft: 'Draf', submitted: 'Diajukan', ordered: 'Diajukan', partial: 'Diterima Sebagian', received: 'Diterima', closed: 'Ditutup', cancelled: 'Dibatalkan' });
});

test('available transitions: submit a draft, cancel an order without receipts, close a partial one', () => {
  assert.deepEqual(availableTransitions('draft'), ['submitted', 'cancelled']);
  assert.deepEqual(availableTransitions('submitted'), ['cancelled']);
  assert.deepEqual(availableTransitions('ordered'), ['cancelled']);
  assert.deepEqual(availableTransitions('partial'), ['closed']);
  assert.deepEqual(availableTransitions('received'), []);
  assert.deepEqual(availableTransitions('closed'), []);
  assert.deepEqual(availableTransitions('cancelled'), []);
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

test('share text of a closed order lists the short items and the close note', () => {
  const closed = { ...request, status: 'closed', closeNote: 'Freon kosong di supplier', items: [
    { ...request.items[0], quantity: 5, receivedQuantity: 5, remainingQuantity: 0 },
    { ...request.items[0], id: 'L9', code: 'K-2', name: 'Freon', unit: 'KG', quantity: 3, receivedQuantity: 1, remainingQuantity: 2 },
  ] };
  const lines = formatPurchaseRequestText(closed).split('\n');
  assert.ok(lines.includes('Status: Ditutup'));
  assert.ok(lines.includes('Barang kurang: K-2 · Freon 2 KG'));
  assert.ok(lines.includes('Keterangan tutup: Freon kosong di supplier'));
  assert.equal(formatPurchaseRequestText(request).includes('Barang kurang'), false);
});
