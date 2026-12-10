import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const loadTs = async path => {
  const code = transformSync(read(path), { loader: 'ts', format: 'esm', target: 'es2022' }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};

test('anggota paket dikenali dari awalan nama atau keterangan "Isi dari paket"', async () => {
  const { isPackageMemberLine } = await loadTs('src/lib/documentLines.ts');
  assert.equal(isPackageMemberLine({ name: '   - Freon R134a', description: '' }), true);
  assert.equal(isPackageMemberLine({ name: 'Freon', description: 'Isi dari paket: Servis Besar' }), true);
  assert.equal(isPackageMemberLine({ name: 'Freon', description: 'isi dari paket: x' }), true);
  assert.equal(isPackageMemberLine({ name: 'Jasa Servis', description: 'Biasa' }), false);
  assert.equal(isPackageMemberLine({ name: 'Jasa Servis' }), false);
});

test('anggota paket diambil berurutan sampai baris non-anggota', async () => {
  const { packageMembersAfter } = await loadTs('src/lib/documentLines.ts');
  const lines = [
    { name: '[PAKET] Servis Besar' },
    { name: '   - Freon' },
    { name: '   - Filter' },
    { name: 'Jasa Lain' },
    { name: '   - Yatim' },
  ];
  assert.deepEqual(packageMembersAfter(lines, 0).map(line => line.name), ['   - Freon', '   - Filter']);
  assert.deepEqual(packageMembersAfter(lines, 3).map(line => line.name), ['   - Yatim']);
  assert.deepEqual(packageMembersAfter(lines, 4), []);
  assert.deepEqual(packageMembersAfter(lines, 99), []);
});

test('label paket dibersihkan dan total baris dihitung harga kali jumlah', async () => {
  const { cleanPackageLabel, lineTotal } = await loadTs('src/lib/documentLines.ts');
  assert.equal(cleanPackageLabel('[PAKET] [paket] Servis Besar'), 'Servis Besar');
  assert.equal(cleanPackageLabel('  Biasa  '), 'Biasa');
  assert.equal(lineTotal([{ price: 10000, qty: 2 }, { price: 5000, qty: 1 }]), 25000);
  assert.equal(lineTotal([]), 0);
});

test('halaman memakai helper baris dokumen bersama', () => {
  for (const path of ['src/pages/WorkOrders.tsx', 'src/pages/SalesInvoice.tsx']) {
    const code = read(path);
    assert.match(code, /from '\.\.\/lib\/documentLines'/, path);
    assert.doesNotMatch(code, /const cleanPackageLabel = /, path);
    assert.doesNotMatch(code, /for \(let cursor = index \+ 1;/, path);
  }
});

test('persen diskon dibulatkan dari subtotal dan 0 bila subtotal kosong', async () => {
  const { discountPercent } = await loadTs('src/lib/documentLines.ts');
  assert.equal(discountPercent(200000, 50000), 25);
  assert.equal(discountPercent(300000, 100000), 33);
  assert.equal(discountPercent(0, 0), 0);
  assert.equal(discountPercent(0, 5000), 0);
});
