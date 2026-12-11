import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const loadTs = async path => {
  const code = transformSync(read(path), { loader: 'ts', format: 'esm', target: 'es2022' }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};
const { previousOpnameMonth, warehousesMissingOpname } = await loadTs('src/lib/opnameReminder.ts');

test('bulan lalu memakai tanggal terakhirnya, termasuk lintas tahun dan kabisat', () => {
  assert.deepEqual(previousOpnameMonth('2026-12-11'), { month: '2026-11', lastDate: '2026-11-30' });
  assert.deepEqual(previousOpnameMonth('2027-01-01'), { month: '2026-12', lastDate: '2026-12-31' });
  assert.deepEqual(previousOpnameMonth('2028-03-31'), { month: '2028-02', lastDate: '2028-02-29' });
});

test('gudang tanpa opname terapan bulan itu diingatkan; draf satu langkah ditawarkan', () => {
  const warehouses = [{ id: 'W1', name: 'Gudang Utama' }, { id: 'W2', name: 'Gudang Belakang' }, { id: 'W3', name: 'Gudang Lama' }, { id: 'W4', name: 'Gudang Baru' }];
  const documents = [
    { id: 'A', warehouseId: 'W1', endDate: '2026-11-30', entryMode: 'simple', result: { status: 'Posted' } },
    { id: 'B', warehouseId: 'W2', endDate: '2026-11-30', entryMode: 'simple', result: { status: 'Draft' } },
    { id: 'C', warehouseId: 'W3', endDate: '2026-11-15', entryMode: 'legacy', result: { status: 'Posted' } },
    { id: 'D', warehouseId: 'W4', endDate: '2026-10-31', entryMode: 'simple', result: { status: 'Posted' } },
    { id: 'E', warehouseId: 'W4', endDate: '2026-11-20', entryMode: 'legacy', result: null },
  ];
  assert.deepEqual(warehousesMissingOpname(warehouses, documents, '2026-11'), [
    { warehouseId: 'W2', warehouseName: 'Gudang Belakang', draftId: 'B' },
    { warehouseId: 'W4', warehouseName: 'Gudang Baru', draftId: null },
  ]);
});

test('daftar Stok Opname menampilkan pengingat dengan aksi buat atau lanjutkan draf', () => {
  const page = read('src/pages/SimpleStockOpname.tsx');
  assert.match(page, /warehousesMissingOpname\(warehouses,documents,reminder\.month\)/);
  assert.match(page, /newDocumentFor\(item\.warehouseId,reminder\.lastDate\)/);
  assert.match(page, />Lanjutkan draf</);
});
