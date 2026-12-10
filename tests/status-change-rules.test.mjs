import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const loadTs = async path => {
  const code = transformSync(read(path), { loader: 'ts', format: 'esm', target: 'es2022' }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};

test('estimasi pekerjaan dalam jam diubah ke menit dan dibatasi 15 menit sampai 24 jam', async () => {
  const { parseEstimatedDurationMinutes } = await loadTs('src/lib/statusChangeRules.ts');
  assert.equal(parseEstimatedDurationMinutes('2'), 120);
  assert.equal(parseEstimatedDurationMinutes('0.25'), 15);
  assert.equal(parseEstimatedDurationMinutes('1.5'), 90);
  assert.equal(parseEstimatedDurationMinutes('24'), 1440);
  assert.equal(parseEstimatedDurationMinutes('0.2'), null);
  assert.equal(parseEstimatedDurationMinutes('24.25'), null);
  assert.equal(parseEstimatedDurationMinutes(''), null);
  assert.equal(parseEstimatedDurationMinutes('abc'), null);
  assert.equal(parseEstimatedDurationMinutes('0'), null);
});

test('alasan Lost Sales wajib dipilih dan catatan wajib bila alasan mensyaratkannya', async () => {
  const { composeLostSalesReason } = await loadTs('src/lib/statusChangeRules.ts');
  const price = { id: 'price', label: 'Harga mahal', isActive: true };
  const other = { id: 'other', label: 'Lainnya', isActive: true, requiresNote: true };

  assert.deepEqual(composeLostSalesReason(undefined, ''), { text: '', valid: false });
  assert.deepEqual(composeLostSalesReason(price, ''), { text: 'Harga mahal', valid: true });
  assert.deepEqual(composeLostSalesReason(price, '  bandingkan dengan bengkel lain '), {
    text: 'Harga mahal — bandingkan dengan bengkel lain',
    valid: true,
  });
  assert.deepEqual(composeLostSalesReason(other, '   '), { text: 'Lainnya: ', valid: false });
  assert.deepEqual(composeLostSalesReason(other, 'pelanggan pindah kota'), {
    text: 'Lainnya: pelanggan pindah kota',
    valid: true,
  });
});

test('dialog ubah status memakai Modal bersama dan halaman tidak lagi menyimpan langkah pembatalan', () => {
  const dialog = read('src/pages/work-orders/StatusChangeDialog.tsx');
  const page = read('src/pages/WorkOrders.tsx');
  assert.match(dialog, /from '\.\.\/\.\.\/components\/ui\/Modal'/);
  assert.doesNotMatch(dialog, /gradient|indigo|violet/);
  assert.match(page, /<StatusChangeDialog/);
  assert.doesNotMatch(page, /setCancelStep|cancelReasonChoice/);
  assert.match(page, /parseEstimatedDurationMinutes\(estimatedDurationInput\)/);
});
