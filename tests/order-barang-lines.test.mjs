import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { transformSync } from 'esbuild';

const source = readFileSync(new URL('../src/lib/orderBarangLines.ts', import.meta.url), 'utf8');
const { addOrderItem, orderLinesFromShortage, orderRequestItems, orderLinesTotal, ORDER_LINE_MAX_QUANTITY } = await import(`data:text/javascript;base64,${Buffer.from(transformSync(source, { loader: 'ts', format: 'esm' }).code).toString('base64')}`);

const item = (id, unit = 'PCS') => ({ id, code: `K-${id}`, name: `Barang ${id}`, unit });
const line = (itemId, quantity, extra = {}) => ({ id: `L-${itemId}`, itemId, code: `K-${itemId}`, name: `Barang ${itemId}`, unit: 'PCS', quantity, note: '', ...extra });

test('adding an item appends one line with quantity 1', () => {
  const result = addOrderItem([], item('I1'), 'L-new');
  assert.equal(result.added, true);
  assert.equal(result.lineId, 'L-new');
  assert.deepEqual(result.lines, [{ id: 'L-new', itemId: 'I1', code: 'K-I1', name: 'Barang I1', unit: 'PCS', quantity: '1', note: '' }]);
});

test('adding an item already listed keeps one line and points at it', () => {
  const lines = [line('I1', '3')];
  const result = addOrderItem(lines, item('I1'), 'L-new');
  assert.equal(result.added, false);
  assert.equal(result.lineId, 'L-I1');
  assert.equal(result.lines, lines);
});

test('short items become lines with the typed or suggested quantity', () => {
  const short = [
    { key: 'A:I1', itemId: 'I1', branchId: 'A', code: 'K-I1', name: 'Barang I1', unit: 'PCS', suggestedQty: 4 },
    { key: 'A:I2', itemId: 'I2', branchId: 'A', code: 'K-I2', name: 'Barang I2', unit: 'KG', suggestedQty: 0 },
  ];
  const result = orderLinesFromShortage(short, { 'A:I1': '', 'A:I2': '7' });
  assert.equal(result.ok, false, 'empty typed text is invalid');
  const ok = orderLinesFromShortage(short, { 'A:I2': '7' });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.lines.map(row => [row.itemId, row.quantity, row.unit, row.code]), [['I1', '4', 'PCS', 'K-I1'], ['I2', '7', 'KG', 'K-I2']]);
  assert.equal(new Set(ok.lines.map(row => row.id)).size, 2, 'line ids are unique');
  assert.deepEqual(orderLinesFromShortage([short[1]], {}), { ok: false, key: 'A:I2' });
});

test('request items need at least one line and whole quantities from 1 to the limit', () => {
  assert.deepEqual(orderRequestItems([]), { ok: false, lineId: '', message: 'Tambahkan minimal satu barang.' });
  for (const bad of ['', '0', '-1', '1.5', 'abc', String(ORDER_LINE_MAX_QUANTITY + 1)]) {
    const result = orderRequestItems([line('I1', '2'), line('I2', bad)]);
    assert.equal(result.ok, false, JSON.stringify(bad));
    assert.equal(result.lineId, 'L-I2');
    assert.match(result.message, /Barang I2/);
  }
  assert.deepEqual(orderRequestItems([line('I1', ' 2 ', { note: ' merk Denso ' })]), { ok: true, items: [{ itemId: 'I1', quantity: 2, note: 'merk Denso' }] });
});

test('totals count lines and sum only valid quantities', () => {
  assert.deepEqual(orderLinesTotal([line('I1', '2'), line('I2', 'x'), line('I3', '5')]), { count: 3, totalQty: 7 });
});
