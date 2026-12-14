import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/itemCode.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { previewItemCode, withCodeBrandFirst, twoDigitSegment } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
const source = path => fs.readFileSync(path, 'utf8');

test('kode barang memakai kategori, merek kendaraan, lalu urutan berikutnya', () => {
  const codes = ['0302-0001', '0302-0007', '0301-0009', '0302-ABCD'];
  assert.equal(previewItemCode(codes, { code: 'KAT-003' }, '02'), '0302-0008');
  assert.equal(previewItemCode(codes, { code: 'KAT-003' }, '05'), '0305-0001');
  assert.equal(previewItemCode([], { code: 'KAT-003' }, undefined), '0301-0001', 'tanpa merek kendaraan memakai Universal 01');
  assert.equal(previewItemCode([], { code: 'KAT-003' }, '7'), '0307-0001');
});

test('segmen kategori sama dengan itemCodeSegment di server', () => {
  assert.equal(twoDigitSegment('KAT-012', '00'), '12');
  assert.equal(twoDigitSegment('Freon Oli', '00'), 'FO');
  assert.equal(twoDigitSegment('', '00'), '00');
});

test('merek untuk kode diletakkan pertama tanpa duplikat', () => {
  assert.deepEqual(withCodeBrandFirst(['A', 'B', 'C'], 'C'), ['C', 'A', 'B']);
  assert.deepEqual(withCodeBrandFirst(['A'], 'B'), ['B', 'A']);
  assert.deepEqual(withCodeBrandFirst(['A', 'B'], ''), ['A', 'B']);
});

test('form barang baru menampilkan pilihan merek untuk kode', () => {
  const page = source('src/pages/ItemsAndServices.tsx');
  const receipt = source('src/pages/GoodsReceiptEntry.tsx');
  assert.match(page, /brandField=\{hasOwnVehicleBrands[\s\S]*?htmlFor="item-vehicle-brand">Merek Kendaraan/);
  assert.match(page, /<VehicleBrandPicker /);
  assert.match(page, /onClick=\{\(\) => openCategoryModal\(\)\} title="Kategori Baru" aria-label="Tambah kategori barang"/);
  assert.match(page, /onClick=\{\(\)=>openBrandEditor\(\)\} title="Merek Baru" aria-label="Tambah merek barang"/);
  assert.match(page, /combineVehicleBrandIds\(pickedVehicleBrandIds, fitmentVehicleBrandIds, !editingItem\)/);
  assert.match(receipt, /htmlFor="quick-item-code-brand">Merek untuk Kode/);
  assert.match(receipt, /withCodeBrandFirst\(\[\.\.\.new Set\(effectiveCompatibilities\.map\(row=>row\.brandId\)\)\],quickCodeBrand\?\.id\|\|''\)/);
});
