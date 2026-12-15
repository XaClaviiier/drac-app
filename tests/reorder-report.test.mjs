import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

async function loadBundled(path) {
  const result = await build({ entryPoints: [new URL(path, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], bundle: true, write: false, format: 'esm', platform: 'node' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
}
const { buildReorderLines, reorderCategoryOptions } = await loadBundled('../src/lib/reorderReport.ts');

const row = (itemId, branchId, warehouseId, quantity, extra = {}) => ({
  itemId, code: itemId, name: `Barang ${itemId}`, categoryName: 'Kat', branchId, branchName: `Cabang ${branchId}`,
  warehouseId, warehouseName: `Gudang ${warehouseId}`, quantity, unit: 'PCS', ...extra,
});
const items = new Map([
  ['I1', { minimumStock: 5, branchMinimums: [{ branchId: 'A', minimumStock: 3, targetStock: 10 }] }],
  ['I2', { minimumStock: 0 }],
  ['I3', { minimumStock: 4, branchMinimums: [{ branchId: 'B', minimumStock: 0, targetStock: null }] }],
]);
const base = { warehouseId: '', keyword: '', avgPerWeek: {}, onOrder: {} };

test('only monitored items at or below their branch minimum are listed, once per branch', () => {
  const lines = buildReorderLines([
    row('I1', 'A', 'WA1', 1), row('I1', 'A', 'WA2', 1),   // total 2 <= 3 (minimum cabang A)
    row('I1', 'B', 'WB1', 5),                              // total B = 5 + 1 = 6 > 5 (minimum global) -> tidak
    row('I1', 'B', 'WB2', 1),
    row('I2', 'A', 'WA1', 0),                              // minimum 0 -> tidak dipantau
    row('I3', 'B', 'WB1', 0),                              // minimum cabang B = 0 -> tidak dipantau
    row('I3', 'A', 'WA1', 4),                              // global 4, stok 4 -> terdaftar
  ], items, base);
  assert.deepEqual(lines.map(line => `${line.itemId}@${line.branchId}`), ['I1@A', 'I3@A']);
  assert.equal(lines[0].quantity, 2);
  assert.equal(lines[0].minStock, 3);
});

test('suggested quantity uses target and subtracts what is already on order', () => {
  const lines = buildReorderLines([row('I1', 'A', 'WA1', 2)], items, { ...base, onOrder: { 'A:I1': 3 }, avgPerWeek: { 'A:I1': 2.5 } });
  assert.equal(lines[0].targetStock, 10);
  assert.equal(lines[0].onOrder, 3);
  assert.equal(lines[0].suggestedQty, 5, 'target 10 - stock 2 - on order 3');
  assert.equal(lines[0].avgPerWeek, 2.5);
  const covered = buildReorderLines([row('I1', 'A', 'WA1', 2)], items, { ...base, onOrder: { 'A:I1': 50 } });
  assert.equal(covered[0].suggestedQty, 0, 'still listed, but nothing more to order');
});

test('warehouse filter compares only that warehouse, keyword filters by code, name and branch', () => {
  const rows = [row('I1', 'A', 'WA1', 1), row('I1', 'A', 'WA2', 9)];
  assert.equal(buildReorderLines(rows, items, base).length, 0, 'all warehouses together: 10 > 3');
  const filtered = buildReorderLines(rows, items, { ...base, warehouseId: 'WA1' });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].warehouseName, 'Gudang WA1');
  assert.equal(buildReorderLines(rows, items, { ...base, warehouseId: 'WA1', keyword: 'zzz' }).length, 0);
  assert.equal(buildReorderLines(rows, items, { ...base, warehouseId: 'WA1', keyword: 'cabang a' }).length, 1);
});

test('rows for unknown items are ignored and negative stock is covered by the suggestion', () => {
  assert.deepEqual(buildReorderLines([row('NOPE', 'A', 'WA1', 0)], items, base), []);
  const negative = buildReorderLines([row('I1', 'A', 'WA1', -4)], items, base);
  assert.equal(negative[0].suggestedQty, 14, 'target 10 - (-4)');
});

test('default item target drives the suggestion when the branch has no target of its own', () => {
  const withDefault = new Map([
    ['D1', { minimumStock: 2, targetStock: 6, branchMinimums: [] }],
    ['D2', { minimumStock: 2, targetStock: 6, branchMinimums: [{ branchId: 'A', minimumStock: 3, targetStock: 10 }] }],
    ['D3', { minimumStock: 2, targetStock: null, branchMinimums: [] }],
    ['D4', { minimumStock: 2, targetStock: 6, branchMinimums: [] }],
  ]);
  const lines = buildReorderLines([
    row('D1', 'A', 'WA1', 1), row('D2', 'A', 'WA1', 1), row('D3', 'A', 'WA1', 1), row('D4', 'A', 'WA1', 5),
  ], withDefault, { ...base, onOrder: { 'A:D1': 2 } });
  const byItem = Object.fromEntries(lines.map(line => [line.itemId, line]));
  assert.deepEqual(Object.keys(byItem), ['D1', 'D2', 'D3'], 'target never pulls a stock above minimum into the report');
  assert.equal(byItem.D1.targetStock, 6);
  assert.equal(byItem.D1.suggestedQty, 3, 'default target 6 - stock 1 - on order 2');
  assert.equal(byItem.D2.suggestedQty, 9, 'branch target 10 wins over default 6');
  assert.equal(byItem.D3.suggestedQty, 1, 'no target: fill up to minimum 2');
});

test('category and empty-stock filters narrow the list; category options cover every listed line', () => {
  const rows = [row('I1', 'A', 'WA1', 0, { categoryName: 'Filter' }), row('I3', 'A', 'WA1', 1, { categoryName: 'Evaporator' }), row('I2', 'A', 'WA1', 0, { categoryName: '', hasStockRecord: true })];
  const all = buildReorderLines(rows, items, base);
  assert.deepEqual(reorderCategoryOptions(all), ['Evaporator', 'Filter'], 'item without a minimum is not a shortage');
  assert.deepEqual(buildReorderLines(rows, items, { ...base, categoryNames: ['Filter'] }).map(line => line.itemId), ['I1']);
  assert.deepEqual(buildReorderLines(rows, items, { ...base, onlyEmpty: true, categoryNames: ['Tanpa Kategori'] }).map(line => line.itemId), ['I2']);
  assert.deepEqual(buildReorderLines(rows, items, { ...base, categoryNames: ['Filter', 'Evaporator'] }).map(line => line.itemId).sort(), ['I1', 'I3'], 'several categories are combined');
  assert.equal(buildReorderLines(rows, items, { ...base, categoryNames: [] }).length, 2, 'no category chosen means all');
  assert.deepEqual(buildReorderLines(rows, items, { ...base, onlyEmpty: true }).map(line => line.itemId).sort(), ['I1', 'I2']);
});

test('empty items without a minimum are listed only under the empty-stock filter, with no suggestion', () => {
  const noMin = new Map([['N1', {}], ['N2', {}], ['N3', {}]]);
  const rows = [row('N1', 'A', 'WA1', 0, { hasStockRecord: true }), row('N2', 'A', 'WA1', 0, { hasStockRecord: false }), row('N3', 'A', 'WA1', 4, { hasStockRecord: true })];
  assert.deepEqual(buildReorderLines(rows, noMin, base), [], 'minimum 0 is not monitored');
  const lines = buildReorderLines(rows, noMin, { ...base, onlyEmpty: true });
  assert.deepEqual(lines.map(line => line.itemId), ['N1']);
  assert.equal(lines[0].suggestedQty, 0);
  assert.equal(lines[0].minStock, 0);
});

test('activity filter keeps lines sold or received in the period and exposes sold quantity', () => {
  const rows = [row('I1', 'A', 'WA1', 0), row('I3', 'A', 'WA1', 0)];
  const opts = { ...base, soldQty: { 'A:I1': 5 }, receivedQty: { 'A:I3': 3 } };
  const lines = buildReorderLines(rows, items, opts);
  assert.equal(lines.find(line => line.itemId === 'I1').soldQty, 5);
  assert.equal(lines.find(line => line.itemId === 'I3').receivedQty, 3);
  assert.deepEqual(buildReorderLines(rows, items, { ...opts, activity: 'sold' }).map(line => line.itemId), ['I1']);
  assert.deepEqual(buildReorderLines(rows, items, { ...opts, activity: 'received' }).map(line => line.itemId), ['I3']);
  assert.deepEqual(buildReorderLines(rows, items, { ...opts, activity: 'any' }).map(line => line.itemId).sort(), ['I1', 'I3']);
  assert.deepEqual(buildReorderLines(rows, items, { ...base, activity: 'any' }), []);
});

test('includeAll lists every monitored or recorded item, with a suggestion only when short', () => {
  const pool = new Map([...items, ['N2', {}], ['N3', {}]]);
  const rows = [row('I1', 'A', 'WA1', 8), row('I3', 'A', 'WA1', 1), row('N2', 'A', 'WA1', 0, { hasStockRecord: false }), row('N3', 'A', 'WA1', 4, { hasStockRecord: true })];
  assert.deepEqual(buildReorderLines(rows, pool, base).map(line => line.itemId), ['I3'], 'default stays a shortage list');
  const all = buildReorderLines(rows, pool, { ...base, includeAll: true });
  assert.deepEqual(all.map(line => line.itemId), ['I1', 'I3', 'N3']);
  assert.equal(all.find(line => line.itemId === 'I1').suggestedQty, 0, 'not short: no suggestion');
  assert.ok(all.find(line => line.itemId === 'I3').suggestedQty > 0, 'short: suggestion kept');
  assert.equal(all.find(line => line.itemId === 'N3').suggestedQty, 0);
});
