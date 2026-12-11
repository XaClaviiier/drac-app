import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';

// Teks yang terlihat pengguna memakai ejaan KBBI "Draf". Nilai status di database
// dan API tetap 'Draft', jadi literal persis 'Draft' / "Draft" / `Draft` diabaikan.
const root = fileURLToPath(new URL('..', import.meta.url));
const walk = dir => readdirSync(dir).flatMap(name => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});
const files = [
  ...walk(join(root, 'src')).filter(path => /\.(tsx?|ts)$/.test(path)),
  ...walk(join(root, 'api')).filter(path => path.endsWith('.php')),
];
const read = path => readFileSync(join(root, path), 'utf8');

test('teks tampilan memakai ejaan Draf, nilai status Draft tidak berubah', () => {
  const offenders = [];
  for (const path of files) {
    readFileSync(path, 'utf8').split(/\r?\n/).forEach((line, index) => {
      // Kunci objek status (mis. `Draft: 'bg-gray-100'`) juga nilai kode, bukan teks.
      const withoutStatus = line.replace(/['"`]Draft['"`]/g, '').replace(/\bDraft(?=\s*:)/g, '');
      if (/\bDraft\b/.test(withoutStatus)) offenders.push(`${path.slice(root.length)}:${index + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
  assert.deepEqual(offenders, []);
});

const loadTs = async path => {
  const code = transformSync(read(path), { loader: 'ts', format: 'esm', target: 'es2022' }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};

test('label status Draft tampil sebagai Draf', async () => {
  const { statusText } = await loadTs('src/lib/statusText.ts');
  assert.equal(statusText('Draft'), 'Draf');
  assert.equal(statusText('Posted'), 'Posted');
  assert.equal(statusText(undefined), '');
  assert.match(read('src/lib/purchaseRequestText.ts'), /draft: 'Draf'/);
  assert.match(read('src/pages/ItemUsages.tsx'), /Draft: 'Draf'/);
  // Status mentah yang bisa bernilai Draft harus lewat statusText/statusLabel.
  const rawStatus = {
    'src/pages/WarehouseTransfers.tsx': /\{t\.status\}/,
    'src/pages/PerformanceBonus.tsx': /\{(row|run)\.status\}/,
    'src/pages/OpeningStockImport.tsx': /(?<!\$)\{document\.status\}/,
    'src/pages/GoodsReceipt.tsx': /\{(r|viewing)\.status\}/,
    'src/pages/StockCountSheetReport.tsx': /\{(x|selected|order)\.status\}/,
    'src/pages/WarehouseTransfersWorkspace.tsx': /\{item\.status\}/,
    'src/pages/GoodsReceiptEntry.tsx': /\{receipt\?\.status \|\| 'Draft'\}/,
  };
  for (const [path, pattern] of Object.entries(rawStatus)) assert.doesNotMatch(read(path), pattern, path);
});

test('daftar Penerimaan Barang menampilkan status Draft sebagai Draf', async () => {
  const { buildSync } = await import('esbuild');
  const { outputFiles } = buildSync({ entryPoints: [join(root, 'src/lib/goodsReceiptPresentation.ts')], bundle: true, format: 'esm', write: false, platform: 'neutral' });
  const { receiptStatusLabel } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
  assert.equal(receiptStatusLabel('Draft'), 'Draf');
  assert.equal(receiptStatusLabel('Difakturkan'), 'Diterima');
  assert.equal(receiptStatusLabel('Diterima'), 'Diterima');
});
