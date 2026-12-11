import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const receipts = readFileSync('api/endpoints/goods-receipts.php', 'utf8');

test('goods receipts can point at an Order Barang and its lines', () => {
  assert.ok(receipts.includes("require_once __DIR__ . '/../purchase-request.php';"));
  assert.ok(receipts.includes('ensurePurchaseRequestReceiptLinks($pdo);'));
  assert.ok(receipts.includes("$input['requestId']") || receipts.includes("$d['requestId']"));
  assert.ok(receipts.includes("'requestItemId'"));
  assert.match(receipts, /INSERT INTO goods_receipts \([^)]*request_id/);
  assert.match(receipts, /INSERT INTO goods_receipt_items \([^)]*request_item_id/);
  assert.ok(receipts.includes("$r['requestId'] = $r['request_id'] ?? null;"), 'GET exposes requestId');
  assert.ok(receipts.includes("'requestItemId' => $i['request_item_id'] ?? null"), 'GET exposes requestItemId per line');
});

test('a linked receipt is validated against the order before it is written', () => {
  const post = receipts.slice(receipts.indexOf("case 'POST':"), receipts.indexOf("case 'PUT':"));
  assert.ok(post.includes('assertReceiptMatchesRequest('));
  assert.ok(post.indexOf('assertReceiptMatchesRequest(') < post.indexOf('INSERT INTO goods_receipts'));
  const put = receipts.slice(receipts.indexOf("case 'PUT':"), receipts.indexOf("case 'DELETE':"));
  assert.ok(put.includes('assertReceiptMatchesRequest('));
  assert.ok(put.indexOf('assertReceiptMatchesRequest(') < put.indexOf('UPDATE goods_receipts SET'));
});

test('order status is recomputed after every receipt write, inside the transaction', () => {
  for (const [from, to] of [["case 'POST':", "case 'PUT':"], ["case 'PUT':", "case 'DELETE':"], ["case 'DELETE':", 'default: respondError']]) {
    const block = receipts.slice(receipts.indexOf(from), receipts.indexOf(to));
    assert.ok(block.includes('syncPurchaseRequestReceipts('), from);
    assert.ok(block.lastIndexOf('syncPurchaseRequestReceipts(') < block.indexOf('$pdo->commit()'), from + ' sync before commit');
  }
  const put = receipts.slice(receipts.indexOf("case 'PUT':"), receipts.indexOf("case 'DELETE':"));
  assert.ok(put.includes("$oldRow['request_id']"), 'PUT also resyncs the order the receipt used to point at');
});
