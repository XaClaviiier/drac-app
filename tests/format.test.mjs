import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const loadTs = async path => {
  const code = transformSync(read(path), { loader: 'ts', format: 'esm', target: 'es2022' }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};

test('input nominal: tampil berpemisah ribuan id-ID dan dibaca kembali sebagai angka', async () => {
  const { formatPaymentInput, parsePaymentInput } = await loadTs('src/lib/format.ts');
  assert.equal(formatPaymentInput(0), '');
  assert.equal(formatPaymentInput(1500000), '1.500.000');
  assert.equal(parsePaymentInput('Rp 1.500.000'), 1500000);
  assert.equal(parsePaymentInput(''), 0);
  assert.equal(parsePaymentInput('abc'), 0);
});

test('tanggal bisnis: kosong jadi tanda strip, tanggal tidak valid dikembalikan apa adanya', async () => {
  const { formatBusinessDate } = await loadTs('src/lib/format.ts');
  assert.equal(formatBusinessDate(undefined), '-');
  assert.equal(formatBusinessDate(''), '-');
  assert.match(formatBusinessDate('2026-12-10'), /10\s+Des\s+2026/);
  assert.match(formatBusinessDate('2026-12-10 09:00:00'), /10\s+Des\s+2026/);
  assert.equal(formatBusinessDate('bukan-tanggal'), 'bukan-tanggal');
});

test('waktu audit: menerima format MySQL dan ISO, tidak valid dikembalikan apa adanya', async () => {
  const { formatAuditTime, localTimeKey } = await loadTs('src/lib/format.ts');
  assert.equal(formatAuditTime(undefined), '-');
  assert.match(formatAuditTime('2026-12-10 09:30:00'), /10\s+Des\s+2026.*09[.:]30/);
  assert.match(formatAuditTime('2026-12-10T09:30:00'), /10\s+Des\s+2026.*09[.:]30/);
  assert.equal(formatAuditTime('bukan-waktu'), 'bukan-waktu');
  assert.equal(localTimeKey(new Date(2026, 11, 10, 9, 5)), '09:05');
});

test('halaman memakai satu helper format bersama, bukan salinan lokal', () => {
  for (const [path, names] of [
    ['src/pages/WorkOrders.tsx', ['formatPaymentInput', 'parsePaymentInput', 'formatBusinessDate', 'formatAuditTime', 'localTimeKey']],
    ['src/pages/SalesInvoice.tsx', ['formatPaymentInput', 'parsePaymentInput', 'formatBusinessDate']],
    ['src/pages/VehicleRegister.tsx', ['formatBusinessDate', 'formatAuditTime']],
  ]) {
    const code = read(path);
    assert.match(code, /from '\.\.\/lib\/format'/, path);
    for (const name of names) assert.doesNotMatch(code, new RegExp(`const ${name} = `), `${path} ${name}`);
  }
});
