import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const receipts = readFileSync('api/endpoints/goods-receipts.php', 'utf8');
const post = receipts.slice(receipts.indexOf("case 'POST':"), receipts.indexOf("case 'PUT':"));
const put = receipts.slice(receipts.indexOf("case 'PUT':"), receipts.indexOf("case 'DELETE':"));

test('a receipt cannot take more than the remaining quantity of its Order Barang (SQLite)', () => {
  const output = execFileSync('php', ['tests/fixtures/goods-receipt-over-request.php'], { encoding: 'utf8', timeout: 60000 });
  const result = JSON.parse(output);
  assert.equal(result.success, true, output);
  assert.ok(result.checks >= 9, output);
});

test('POST checks the remaining quantity only for a receipt that counts, before writing', () => {
  assert.match(post, /if\(\$requestId!==''&&\$newStatus!=='Draft'\)assertReceiptQuantitiesWithinRequest\(\$pdo,\$requestId,null,/);
  assert.ok(post.indexOf('assertReceiptQuantitiesWithinRequest(') < post.indexOf('INSERT INTO goods_receipts'));
});

test('PUT checks the remaining quantity for a counted receipt, excluding itself, before writing', () => {
  assert.match(put, /if\(\$requestId!==''&&\$receiptCounts\)assertReceiptQuantitiesWithinRequest\(\$pdo,\$requestId,\$id,/);
  assert.ok(put.indexOf('assertReceiptQuantitiesWithinRequest(') < put.indexOf('UPDATE goods_receipts SET'));
});

test('PUT keeps the stored receipt number and never trusts the one from the browser', () => {
  assert.doesNotMatch(put, /\$d\['receiptNumber'\]/);
  assert.ok(put.includes("$receiptNumber=(string)$oldRow['receipt_number'];"));
});

test('PUT failure does not leak the database message to the browser', () => {
  assert.doesNotMatch(put, /respondError\('Gagal update penerimaan', 500, \$e->getMessage\(\)\)/);
  assert.ok(put.includes("error_log(\"[goods receipt update {$errorReference}] \".$e->getMessage());"));
});
