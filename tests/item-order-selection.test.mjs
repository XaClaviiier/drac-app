import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/orderBarangLines.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { orderLinesFromItems } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
const item = (id, stock, target) => ({ id, code: id, name: id, unit: 'PCS', stock, target });

test('jumlah awal mengisi sampai target, atau 1', () => {
  const lines = orderLinesFromItems([item('A', 3, 10), item('B', 3, null), item('C', 12, 10), item('D', -2, 5)]);
  assert.deepEqual(lines.map(line => line.quantity), ['7', '1', '1', '7']);
  assert.equal(new Set(lines.map(line => line.id)).size, 4);
});

test('Barang & Jasa membuka form Order Barang terisi dan mengosongkan pilihan', () => {
  const page = fs.readFileSync('src/pages/ItemsAndServices.tsx', 'utf8');
  assert.match(page, /setOrderItemIds\(\[\]\);\s*navigate\('\/requests\/new', \{ state: \{ fromShortage: \{ lines, source: 'items' \} \} \}\);/);
  assert.match(page, /data-item-order-bar/);
});
