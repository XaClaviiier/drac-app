import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';

const code = transformSync(fs.readFileSync(new URL('../src/lib/warningLamp.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' }).code;
const { buildWarningRows, summarizeWarnings, isAgedUnpaid } = await import(`data:text/javascript,${encodeURIComponent(code)}`);

const all = { workOrders: true, negativeStock: true, belowMinimum: true, invoices: true, cash: true };
const base = { workOrders: [], negativeStock: 0, belowMinimum: 0, agedInvoices: 0, unsubmittedCash: 0, can: all };

test('lampu mati bila tidak ada masalah', () => {
  assert.deepEqual(summarizeWarnings(buildWarningRows(base)), { total: 0, level: null });
});

test('stok minus menyalakan merah dan berada di atas peringatan kuning', () => {
  const rows = buildWarningRows({ ...base, belowMinimum: 3, negativeStock: 2 });
  assert.deepEqual(rows.map(row => [row.key, row.level, row.count]), [['negative-stock', 'red', 2], ['below-minimum', 'yellow', 3]]);
  assert.deepEqual(summarizeWarnings(rows), { total: 5, level: 'red' });
});

test('WO belum faktur merah hanya setelah kritis', () => {
  const level = severity => buildWarningRows({ ...base, workOrders: [{ kind: 'invoice', severity }] })[0].level;
  assert.equal(level('warning'), 'yellow');
  assert.equal(level('critical'), 'red');
});

test('baris tanpa hak akses tidak tampil', () => {
  const rows = buildWarningRows({ ...base, negativeStock: 4, unsubmittedCash: 5000, can: { ...all, negativeStock: false, cash: false } });
  assert.deepEqual(rows, []);
});

test('faktur dihitung setelah lewat tujuh hari dan belum lunas', () => {
  const invoice = { date: '2026-12-01', total: 100, payment: 0 };
  assert.equal(isAgedUnpaid(invoice, '2026-12-08'), false);
  assert.equal(isAgedUnpaid(invoice, '2026-12-09'), true);
  assert.equal(isAgedUnpaid({ ...invoice, payment: 100 }, '2026-12-09'), false);
});
