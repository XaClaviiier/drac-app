import assert from 'node:assert/strict';
import test from 'node:test';
import { transformSync } from 'esbuild';

const source = await import('node:fs').then(fs => fs.readFileSync(new URL('../src/lib/reorderRequestDraft.ts', import.meta.url), 'utf8'));
const { selectionBranch, buildRequestItems, orderedKeys, orderSummary, orderUnitTotals, selectionHintText } = await import(`data:text/javascript;base64,${Buffer.from(transformSync(source, { loader: 'ts', format: 'esm' }).code).toString('base64')}`);

const line = (itemId, branchId, suggestedQty = 4) => ({ key: `${branchId}:${itemId}`, itemId, branchId, suggestedQty });

test('selection must be non-empty and belong to a single branch', () => {
  assert.deepEqual(selectionBranch([]), { ok: false, reason: 'empty' });
  assert.deepEqual(selectionBranch([line('I1', 'A'), line('I2', 'A')]), { ok: true, branchId: 'A' });
  assert.deepEqual(selectionBranch([line('I1', 'A'), line('I2', 'B')]), { ok: false, reason: 'multi-branch' });
});

test('request items default to the suggested quantity and honour edited quantities', () => {
  const result = buildRequestItems([line('I1', 'A', 4), line('I2', 'A', 7)], { 'A:I2': '10' });
  assert.deepEqual(result, { ok: true, items: [{ itemId: 'I1', quantity: 4, note: '' }, { itemId: 'I2', quantity: 10, note: '' }] });
});

test('a line with no suggestion still needs an explicit quantity of at least 1', () => {
  assert.equal(buildRequestItems([line('I1', 'A', 0)], {}).ok, false);
  assert.deepEqual(buildRequestItems([line('I1', 'A', 0)], { 'A:I1': '2' }).items, [{ itemId: 'I1', quantity: 2, note: '' }]);
});

test('fractional, zero, negative and blank quantities are rejected with the offending key', () => {
  for (const bad of ['1.5', '0', '-3', '', 'abc']) {
    const result = buildRequestItems([line('I1', 'A', 4)], { 'A:I1': bad });
    assert.equal(result.ok, false, `quantity "${bad}" must be rejected`);
    assert.equal(result.key, 'A:I1');
  }
});

test('a line is ordered when a quantity is typed; blank and zero are not ordered', () => {
  assert.deepEqual([...orderedKeys({ 'A:I1': '3', 'A:I2': '', 'A:I3': '0', 'A:I4': ' 2 ', 'A:I5': '1.5' })].sort(), ['A:I1', 'A:I4', 'A:I5']);
  assert.deepEqual([...orderedKeys({})], []);
});

test('order summary counts lines and sums valid quantities with suggestions as default', () => {
  assert.deepEqual(orderSummary([line('I1', 'A', 2), line('I2', 'A', 23)], {}), { count: 2, totalQty: 25 });
  assert.deepEqual(orderSummary([line('I1', 'A', 2), line('I2', 'A', 23)], { 'A:I2': '5' }), { count: 2, totalQty: 7 });
  assert.deepEqual(orderSummary([line('I1', 'A', 2)], { 'A:I1': '1.5' }), { count: 1, totalQty: 0 });
});

test('selection hint explains why the order button is disabled', () => {
  assert.equal(selectionHintText({ ok: false, reason: 'empty' }), 'Isi jumlah pesan pada barang yang akan dipesan.');
  assert.equal(selectionHintText({ ok: false, reason: 'multi-branch' }), 'Pilih barang dari satu cabang saja untuk satu Purchase Order.');
  assert.equal(selectionHintText({ ok: true, branchId: 'A' }), '');
});

test('order totals are split per unit so PCS and BOTOL are never added together', () => {
  const unitLine = (itemId, unit) => ({ key: `A:${itemId}`, itemId, branchId: 'A', suggestedQty: 0, unit });
  const lines = [unitLine('I1', 'PCS'), unitLine('I2', 'BOTOL'), unitLine('I3', 'PCS')];
  assert.deepEqual(orderUnitTotals(lines, { 'A:I1': '3', 'A:I2': '2', 'A:I3': '1' }), [{ unit: 'PCS', qty: 4 }, { unit: 'BOTOL', qty: 2 }]);
  assert.deepEqual(orderUnitTotals(lines, { 'A:I1': 'x', 'A:I2': '2' }), [{ unit: 'BOTOL', qty: 2 }], 'invalid or empty quantities are left out');
  assert.deepEqual(orderUnitTotals([unitLine('I4', '')], { 'A:I4': '5' }), [{ unit: 'unit', qty: 5 }]);
});
