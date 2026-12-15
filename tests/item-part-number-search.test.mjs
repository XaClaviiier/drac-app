import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

const result = await build({ entryPoints: ['src/lib/itemSearchRules.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { matchesPartNumber } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

const item = { oemPartNumber: '79310-SAA-003', alternatePartNumbers: 'ND-116120, KYB.445' };

test('nomor part OEM dan alternatif bisa dicari, strip dan titik diabaikan', () => {
  for (const query of ['79310-saa-003', '79310saa003', 'saa 003', 'nd116120', 'kyb445']) {
    assert.equal(matchesPartNumber(item, query), true, query);
  }
});

test('nomor part tidak cocok untuk kata lain, query tanpa huruf angka, atau gabungan dua nomor', () => {
  for (const query of ['kompresor', '-', '', '120kyb']) {
    assert.equal(matchesPartNumber(item, query), false, query);
  }
  assert.equal(matchesPartNumber({}, '79310'), false);
});

test('daftar Barang dan Jasa memakai pencarian nomor part', () => {
  assert.match(fs.readFileSync('src/pages/ItemsAndServices.tsx', 'utf8'), /matchesPartNumber\(item, q\)/);
});

test('pencarian stok mengenal kata min', async () => {
  const { parseItemStockSearch, matchesStockSearch } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
  assert.deepEqual(parseItemStockSearch('freon <=min').stocks, [{ operator: '<=', value: 'min' }]);
  assert.equal(parseItemStockSearch('freon <=min').text, 'freon');
  assert.deepEqual(parseItemStockSearch('stok=min, =0').stocks.map(row => row.value), ['min', 0]);
  assert.equal(parseItemStockSearch('<minyak').stocks, undefined);
  assert.equal(matchesStockSearch(2, '<=', 'min', 2), true);
  assert.equal(matchesStockSearch(3, '>=', 'min', 2), true);
  assert.equal(matchesStockSearch(0, '<=', 'min', 0), false);
});
