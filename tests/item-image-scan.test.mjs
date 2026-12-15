import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

const load = async entry => {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'node' });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
};
const { fitWithin, dataUrlBytes } = await load('src/lib/itemImage.ts');
const { findItemsByScan, normalizeScan } = await load('src/lib/barcodeScan.ts');
const source = path => fs.readFileSync(path, 'utf8');

test('foto diperkecil ke sisi terpanjang 800 px tanpa memperbesar foto kecil', () => {
  assert.deepEqual(fitWithin(4000, 3000), { width: 800, height: 600 });
  assert.deepEqual(fitWithin(3000, 4000), { width: 600, height: 800 });
  assert.deepEqual(fitWithin(400, 300), { width: 400, height: 300 });
});

test('ukuran data URL dihitung dari base64', () => {
  assert.equal(dataUrlBytes('data:image/jpeg;base64,QUJD'), 3);
  assert.equal(dataUrlBytes('data:image/jpeg;base64,QUI='), 2);
});

test('scan mencocokkan barcode, lalu kode, lalu OEM, dan melewati jasa', () => {
  const items = [
    { id: '1', type: 'Persediaan', code: 'A-1', barcode: '899123', oemPartNumber: 'OEM-1' },
    { id: '2', type: 'Persediaan', code: '899123', barcode: '' },
    { id: '3', type: 'Jasa', code: 'J-1', barcode: '555' },
    { id: '4', type: 'Persediaan', code: 'B-2', oemPartNumber: 'ab-12' },
  ];
  assert.deepEqual(findItemsByScan(items, ' 899123\n').map(i => i.id), ['1']);
  assert.deepEqual(findItemsByScan(items, 'a-1').map(i => i.id), ['1']);
  assert.deepEqual(findItemsByScan(items, 'AB-12').map(i => i.id), ['4']);
  assert.deepEqual(findItemsByScan(items, '555'), []);
  assert.deepEqual(findItemsByScan(items, '  '), []);
  assert.equal(normalizeScan(' A b\t1 '), 'ab1');
});

test('server membatasi foto 300 KB dan menghapus file lama', () => {
  const php = source('api/item-images.php');
  assert.match(php, /ITEM_IMAGE_MAX_BYTES = 307200/);
  assert.match(php, /getimagesizefromstring/);
  assert.match(php, /deleteItemImageFile\(\$oldFile\)/);
  const items = source('api/endpoints/items.php');
  assert.match(items, /\$action === 'image'/);
  assert.match(items, /deleteItemImageFile\(\$oldImage/);
});

test('kamera diizinkan untuk scan barcode', () => {
  assert.match(source('public/.htaccess'), /camera=\(self\)/);
});
