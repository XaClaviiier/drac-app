import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/itemVehicleBrands.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { itemVehicleBrandIds, combineVehicleBrandIds } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

const brands = [{ id: 'T', isActive: true }, { id: 'D', isActive: true }, { id: 'X', isActive: false }];
const row = (brandId, fitmentStatus = 'Pending') => ({ brandId, fitmentStatus });

test('merek barang mengikuti urutan kecocokan tanpa ganda', () => {
  assert.deepEqual(itemVehicleBrandIds([row('T'), row('D'), row('T')], brands, ['U']), ['T', 'D']);
});

test('baris ditolak dan merek nonaktif diabaikan, lalu memakai merek tersimpan', () => {
  assert.deepEqual(itemVehicleBrandIds([row('T', 'Rejected'), row('X')], brands, ['U']), ['U']);
});

test('pilihan tangan memimpin hanya pada barang baru', () => {
  assert.deepEqual(combineVehicleBrandIds(['D'], ['T', 'D'], true), ['D', 'T']);
  assert.deepEqual(combineVehicleBrandIds(['D'], ['T'], false), ['T', 'D']);
  assert.deepEqual(combineVehicleBrandIds([], ['T'], true), ['T']);
});
