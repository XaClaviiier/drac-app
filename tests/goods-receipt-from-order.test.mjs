import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

async function loadBundled(path) {
  const result = await build({ entryPoints: [new URL(path, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], bundle: true, write: false, format: 'esm', platform: 'node' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
}
const { receiptLinesFromOrder, receiptItemsFromOrder, orderRemainingByLine, orderRemainingForLine, exceedsOrderRemaining } = await loadBundled('../src/lib/receiptFromOrder.ts');
const read = path => readFileSync(path, 'utf8');

test('receipt lines take the remaining quantity of each order line', () => {
  const items = [{ id: 'I1', code: 'K-1', name: 'Kompresor', unit: 'PCS' }, { id: 'I2', code: 'F-1', name: 'Freon', unit: 'KG' }];
  const order = { items: [
    { id: 'O1-001', itemId: 'I1', remainingQuantity: 4 },
    { id: 'O1-002', itemId: 'I2', remainingQuantity: 0 },
    { id: 'O1-003', itemId: 'GONE', remainingQuantity: 2 },
  ] };
  assert.deepEqual(receiptLinesFromOrder(order, items), [{ itemId: 'I1', qty: 4, requestItemId: 'O1-001' }]);
});

test('Terima Barang on an order opens a receipt prefilled from it', () => {
  const editor = read('src/pages/OrderBarangEditor.tsx');
  assert.match(editor, /navigate\('\/receipts\/new', \{ state: \{ fromOrder: \{ id: order\.id, requestNumber: order\.requestNumber, lines: receiptLinesFromOrder\(order, data\.items\) \} \} \}\)/);
  const workspace = read('src/pages/GoodsReceiptWorkspace.tsx');
  assert.match(workspace, /fromOrder/);
  assert.ok(workspace.includes('Ganti draf penerimaan dengan barang dari Order Barang'));
  // '.' di route layout menunjuk /receipts; state dibersihkan di halaman yang sama.
  assert.match(workspace, /navigate\(location\.pathname, \{ replace: true, state: null \}\)/);
  assert.match(workspace, /handledOrderState\.current === location\.key/, 'state handled once even when effects rerun');
  const entry = read('src/pages/GoodsReceiptEntry.tsx');
  assert.ok(entry.includes('Dari Order Barang'));
  assert.ok(entry.includes('requestId: form.requestId'));
  const types = read('src/types/index.ts');
  assert.match(types, /requestItemId\?: string;/);
  assert.match(types, /requestId\?: string \| null;/);
});

test('receipts loaded for the app keep their order links, so editing a receipt keeps them', () => {
  const allData = read('api/endpoints/all-data.php');
  assert.ok(allData.includes("'requestItemId' => $i['request_item_id'] ?? null"));
  assert.ok(allData.includes("$r['requestId'] = $r['request_id'] ?? null;"));
});

test('receipt items from an order carry the master purchase price, like lines added by hand', () => {
  const items = [
    { id: 'I1', code: 'K-1', name: 'Kompresor', unit: 'PCS', purchasePrice: 1250000 },
    { id: 'I2', code: 'F-1', name: 'Freon', unit: 'KG', purchasePrice: 0 },
  ];
  const order = { id: 'O1', requestNumber: 'OB-1', lines: [
    { itemId: 'I1', qty: 2, requestItemId: 'O1-001' },
    { itemId: 'I2', qty: 3, requestItemId: 'O1-002' },
    { itemId: 'GONE', qty: 1, requestItemId: 'O1-003' },
  ] };
  const lines = receiptItemsFromOrder(order, items);
  assert.equal(lines.length, 2);
  assert.deepEqual(lines.map(l => [l.itemId, l.qty, l.unitPrice, l.discountPercent, l.discountAmount, l.subtotal, l.requestItemId]), [
    ['I1', 2, 1250000, 0, 0, 2500000, 'O1-001'],
    ['I2', 3, 0, 0, 0, 0, 'O1-002'],
  ]);
});

test('lines added by hand and lines from an order use the same price source', () => {
  const entry = read('src/pages/GoodsReceiptEntry.tsx');
  assert.match(entry, /unitPrice:item\.purchasePrice\|\|0/);
  const lib = read('src/lib/receiptFromOrder.ts');
  assert.match(lib, /unitPrice: item\.purchasePrice \|\| 0/);
  assert.doesNotMatch(lib, /unitPrice: 0\b/);
});

test('order remaining is kept per order line and compared with the receipt quantity', () => {
  const order = { id: 'O1', requestNumber: 'OB-1', lines: [
    { itemId: 'I1', qty: 4, requestItemId: 'O1-001' },
    { itemId: 'I2', qty: 2, requestItemId: 'O1-002' },
  ] };
  const remaining = orderRemainingByLine(order);
  assert.deepEqual(remaining, { 'O1-001': 4, 'O1-002': 2 });
  assert.equal(orderRemainingForLine(remaining, { requestItemId: 'O1-001' }), 4);
  assert.equal(orderRemainingForLine(remaining, { requestItemId: 'MANUAL' }), null, 'a line outside the order has no remaining');
  assert.equal(orderRemainingForLine(remaining, {}), null);
  assert.equal(orderRemainingForLine(undefined, { requestItemId: 'O1-001' }), null, 'a receipt not from an order has no remaining');
  assert.equal(exceedsOrderRemaining(5, 4), true);
  assert.equal(exceedsOrderRemaining(4, 4), false);
  assert.equal(exceedsOrderRemaining(3, 4), false);
  assert.equal(exceedsOrderRemaining(99, null), false, 'no limit without an order line');
});

test('the receipt form shows the order remaining per line and flags a quantity over it', () => {
  const workspace = read('src/pages/GoodsReceiptWorkspace.tsx');
  assert.match(workspace, /requestRemaining: orderRemainingByLine\(fromOrder\)/);
  assert.match(workspace, /requestRemaining\?: Record<string, number>/);
  const entry = read('src/pages/GoodsReceiptEntry.tsx');
  assert.ok(entry.includes("'Sisa Order'"), 'desktop column header');
  assert.match(entry, /orderRemainingForLine\(form\.requestRemaining,\s*line\)/, 'remaining looked up per line');
  assert.match(entry, /exceedsOrderRemaining\(line\.qty,\s*lineRemaining\)/, 'quantity over the remaining is flagged');
  assert.ok(entry.includes('Sisa Order</span>'), 'mobile card shows it too');
});
