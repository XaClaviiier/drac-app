import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadComponent } from './helpers/render-component.mjs';

const describeServiceLineMaster = await loadComponent('src/lib/serviceLineMaster.ts', 'describeServiceLineMaster');

const keyOf = row => `${row.brandName}|${row.modelName}`;
const base = { lineName: '   - FREON R134A', memberMasters: [], branchId: 'BR-1', warehouses: [], warehouseStocks: [], compatibilityKey: keyOf };
const warehouse = (id, extra = {}) => ({ id, branchId: 'BR-1', isActive: true, isSystem: false, isSellable: true, ...extra });

test('tanpa master: nama dari baris WO, satuan dan stok kosong', () => {
  const result = describeServiceLineMaster({ ...base, master: undefined });
  assert.equal(result.masterName, 'FREON R134A');
  assert.equal(result.unit, '—');
  assert.equal(result.warehouseLabel, 'Data master tidak tersedia');
  assert.equal(result.stock, undefined);
  assert.equal(result.sellableStock, undefined);
  assert.equal(result.hasBranchStock, false);
});

test('satuan memakai master, atau JASA/PAKET/PCS sesuai jenis bila kosong', () => {
  const unitOf = (type, unit = '') => describeServiceLineMaster({ ...base, master: { name: 'X', type, unit } }).unit;
  assert.equal(unitOf('Persediaan', 'KALENG'), 'KALENG');
  assert.equal(unitOf('Jasa'), 'JASA');
  assert.equal(unitOf('Group'), 'PAKET');
  assert.equal(unitOf('Persediaan'), 'PCS');
});

test('label gudang hanya informasi: dipilih saat membuat faktur', () => {
  const labelOf = type => describeServiceLineMaster({ ...base, master: { name: 'X', type, unit: 'PCS' } }).warehouseLabel;
  assert.equal(labelOf('Persediaan'), 'Dipilih saat membuat faktur');
  assert.equal(labelOf('Group'), 'Per komponen saat membuat faktur');
  assert.equal(labelOf('Jasa'), 'Tidak menggunakan stok');
});

test('stok cabang dijumlah dari gudang aktif non-sistem; bisa dijual hanya gudang jual dikurangi reservasi', () => {
  const result = describeServiceLineMaster({
    ...base,
    master: { id: 'IT-1', name: 'FREON', type: 'Persediaan', unit: 'KALENG' },
    warehouses: [
      warehouse('W-JUAL'),
      warehouse('W-SERVIS', { isSellable: false }),
      warehouse('W-MATI', { isActive: false }),
      warehouse('W-SISTEM', { isSystem: true }),
      warehouse('W-LAIN', { branchId: 'BR-2' }),
    ],
    warehouseStocks: [
      { itemId: 'IT-1', warehouseId: 'W-JUAL', quantity: 10, reservedQuantity: 3 },
      { itemId: 'IT-1', warehouseId: 'W-SERVIS', quantity: 5, reservedQuantity: 0 },
      { itemId: 'IT-1', warehouseId: 'W-MATI', quantity: 100, reservedQuantity: 0 },
      { itemId: 'IT-1', warehouseId: 'W-SISTEM', quantity: 100, reservedQuantity: 0 },
      { itemId: 'IT-1', warehouseId: 'W-LAIN', quantity: 100, reservedQuantity: 0 },
      { itemId: 'IT-2', warehouseId: 'W-JUAL', quantity: 100, reservedQuantity: 0 },
    ],
  });
  assert.equal(result.hasBranchStock, true);
  assert.equal(result.stock, 15);
  assert.equal(result.sellableStock, 7);
});

test('ringkasan stok cabang di master didahulukan untuk stok; tanpa gudang, bisa dijual dari ringkasan', () => {
  const master = { id: 'IT-1', name: 'FREON', type: 'Persediaan', unit: 'PCS', branchStocks: { 'BR-1': { stock: 9, sellableStock: 4 } } };
  const noWarehouse = describeServiceLineMaster({ ...base, master });
  assert.equal(noWarehouse.stock, 9);
  assert.equal(noWarehouse.sellableStock, 4);
  assert.equal(noWarehouse.hasBranchStock, true);
  const withWarehouse = describeServiceLineMaster({ ...base, master, warehouses: [warehouse('W-JUAL')], warehouseStocks: [{ itemId: 'IT-1', warehouseId: 'W-JUAL', quantity: 2, reservedQuantity: 0 }] });
  assert.equal(withWarehouse.stock, 9);
  assert.equal(withWarehouse.sellableStock, 2);
});

test('kecocokan kendaraan: milik master langsung, atau gabungan anggota paket tanpa duplikat', () => {
  const avanza = { brandName: 'TOYOTA', modelName: 'AVANZA' };
  const xenia = { brandName: 'DAIHATSU', modelName: 'XENIA' };
  const direct = describeServiceLineMaster({ ...base, master: { name: 'X', type: 'Persediaan', unit: 'PCS', vehicleCompatibilities: [avanza] }, memberMasters: [{ vehicleCompatibilities: [xenia] }] });
  assert.deepEqual(direct.compatibilities, [avanza]);
  const fromPackage = describeServiceLineMaster({ ...base, master: { name: 'PAKET', type: 'Group', unit: '' }, memberMasters: [{ vehicleCompatibilities: [avanza, xenia] }, undefined, { vehicleCompatibilities: [{ ...avanza }] }] });
  assert.deepEqual(fromPackage.compatibilities.map(keyOf), ['TOYOTA|AVANZA', 'DAIHATSU|XENIA']);
});
