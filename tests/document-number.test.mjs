import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const run = () => {
  const fixture = fileURLToPath(new URL('./fixtures/document-number.php', import.meta.url));
  return JSON.parse(execFileSync(process.env.PHP_BINARY || 'php', [fixture], { encoding: 'utf8' }));
};

test('kode cabang dokumen wajib ada dan tidak pernah jatuh ke X', () => {
  const result = run();
  assert.equal(result.codeNormalized, 'C');
  assert.equal(result.codeMissingRejected, true);
  assert.equal(result.codeBlankRejected, true);
  assert.match(result.codeMessageNamesBranch, /BR-009/);
});

test('format nomor WO dan faktur tidak berubah untuk cabang bernomor', () => {
  const result = run();
  assert.equal(result.wo, 'WO-D261210007');
  assert.equal(result.woDigits5, 'WO-C26010200012');
  assert.equal(result.invoice, 'D263007');
  assert.equal(result.invoiceBranch2, 'C262015');
});

test('nextDocumentNumber memakai aturan murni, menolak cabang tanpa kode, dan memeriksa nomor yang sudah ada', () => {
  const config = readFileSync(new URL('../api/config.php', import.meta.url), 'utf8');
  const body = config.slice(config.indexOf('function nextDocumentNumber('), config.indexOf('function adjustBranchStock('));
  assert.match(config, /require_once __DIR__ \. '\/document-number\.php'/);
  assert.doesNotMatch(body, /\?\? 'X'/);
  assert.match(body, /documentNumberBranchCode\(/);
  assert.match(body, /allocateUniqueDocumentNumber\(/);
  assert.match(body, /SELECT 1 FROM work_orders WHERE wo_number = \?/);
  assert.match(body, /SELECT 1 FROM sales_invoices WHERE invoice_number = \?/);
});

test('penghitung dimajukan sampai nomor belum dipakai dan berhenti bila semua terpakai', () => {
  const result = run();
  assert.equal(result.uniqueNumber, 'WO-D261210003');
  assert.equal(result.uniqueCalls, 3);
  assert.equal(result.exhaustedRejected, true);
});
