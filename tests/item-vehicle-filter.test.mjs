import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/itemVehicleFilter.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { matchesItemVehicle, itemVehicleFilterOptions, ccLabel } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

const row = (brandId, modelName, engineCc, fitmentStatus = 'Pending') => ({ brandId, modelName, engineCc, fitmentStatus });
const item = (vehicleCompatibilities, vehicleBrandIds = []) => ({ vehicleCompatibilities, vehicleBrandIds });
const filter = (patch) => ({ brandIds: [], models: [], ccs: [], ...patch });
const avanza = item([row('T', 'Avanza', 1500), row('D', 'Terios', 1300)], ['H']);

test('tanpa pilihan semua barang lolos', () => {
  assert.equal(matchesItemVehicle(item([]), filter({})), true);
});

test('merek mencakup merek pilihan tangan dan mengabaikan baris ditolak', () => {
  assert.equal(matchesItemVehicle(avanza, filter({ brandIds: ['H'] })), true);
  assert.equal(matchesItemVehicle(item([row('T', 'Avanza', 1500, 'Rejected')]), filter({ brandIds: ['T'] })), false);
});

test('merek, tipe, dan CC harus dipenuhi baris yang sama', () => {
  assert.equal(matchesItemVehicle(avanza, filter({ brandIds: ['T'], models: ['Avanza'], ccs: [ccLabel(1500)] })), true);
  assert.equal(matchesItemVehicle(avanza, filter({ brandIds: ['T'], ccs: [ccLabel(1300)] })), false);
});

test('baris tanpa CC hanya cocok bila merek atau tipe ikut dipilih', () => {
  const anyCc = item([row('T', 'Rush', null)]);
  assert.equal(matchesItemVehicle(anyCc, filter({ ccs: [ccLabel(1500)] })), false);
  assert.equal(matchesItemVehicle(anyCc, filter({ models: ['Rush'], ccs: [ccLabel(1500)] })), true);
});

test('pilihan tipe dan CC mengikuti merek yang dipilih', () => {
  const options = itemVehicleFilterOptions([avanza], filter({ brandIds: ['D'] }));
  assert.deepEqual(options.models, ['Terios']);
  assert.deepEqual(options.ccs, [ccLabel(1300)]);
  assert.deepEqual(options.brandIds.sort(), ['D', 'H', 'T']);
});
