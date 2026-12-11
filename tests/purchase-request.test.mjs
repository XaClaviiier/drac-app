import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('purchase requests: item validation, status rules, numbering, scoping and open quantities (SQLite)', () => {
  const output = execFileSync('php', ['tests/fixtures/purchase-request-unit.php'], { encoding: 'utf8', timeout: 60000 });
  const result = JSON.parse(output);
  assert.equal(result.success, true, output);
  assert.ok(result.checks >= 75, output);
});

test('Order Barang status changes by hand are limited to submit, cancel, and closing a partial order', () => {
  const endpoint = readFileSync('api/endpoints/purchase-requests.php', 'utf8');
  assert.ok(endpoint.includes("purchaseRequestInitialStatus($input['status'] ?? '')"));
  assert.ok(endpoint.includes("!in_array($newStatus, ['submitted', 'cancelled', 'closed'], true)"));
  assert.ok(endpoint.includes("'Status tidak dapat diubah manual'"));
  assert.ok(endpoint.includes('assertPurchaseRequestCancellable('));
  assert.ok(!endpoint.includes("'request:order'"), 'no path orders or marks received by hand');
  assert.ok(!/Purchase Order/.test(endpoint), 'messages say Order Barang');
});

test('Order Barang detail lists its receipts and remaining quantity per line', () => {
  const endpoint = readFileSync('api/endpoints/purchase-requests.php', 'utf8');
  const library = readFileSync('api/purchase-request.php', 'utf8');
  assert.ok(endpoint.includes('ensurePurchaseRequestReceiptLinks($pdo);'));
  assert.ok(endpoint.includes("'receipts'"));
  assert.match(endpoint, /SELECT id,receipt_number,date,status FROM goods_receipts WHERE request_id=\? ORDER BY date DESC/);
  assert.ok(library.includes("'remainingQuantity' => max(0, (int)$item['requested_qty'] - (int)$item['received_qty'])"));
});

test('stock balances mark whether the warehouse ever recorded the item', () => {
  const reports = readFileSync('api/endpoints/inventory-reports.php', 'utf8');
  assert.ok(reports.includes("'hasStockRecord' => $stock !== []"));
  assert.ok(reports.includes("'received' => inventoryInboundReport("));
});

test('the endpoint records the chosen requester instead of always the actor', () => {
  const endpoint = readFileSync('api/endpoints/purchase-requests.php', 'utf8');
  assert.ok(endpoint.includes("purchaseRequestRequesterId($pdo, $input['requestedById'] ?? '', (string)($actor['id'] ?? ''), $branchId)"));
  assert.ok(endpoint.includes("'requestedBy' => $requesterId"));
});

test('Order Barang date comes from the form: past dates allowed, numbering follows that month, drafts can change it', () => {
  const endpoint = readFileSync('api/endpoints/purchase-requests.php', 'utf8');
  assert.ok(endpoint.includes("$requestDate = purchaseRequestDate($input['requestedAt'] ?? '', date('Y-m-d'));"));
  assert.ok(endpoint.includes("nextPurchaseRequestNumber($pdo, $branchId, (string)$branch->fetchColumn(), str_replace('-', '', substr($requestDate, 0, 7)))"));
  assert.ok(endpoint.includes("'requestedAt' => $requestDate . ' ' . date('H:i:s')"));
  assert.ok(endpoint.includes("purchaseRequestDate($input['requestedAt'], date('Y-m-d')) . substr((string)$request['requested_at'], 10)"), 'draft keeps its time of day');
  assert.ok(endpoint.includes('UPDATE purchase_requests SET supplier_id=?, notes=?, requested_at=? WHERE id=?'));
});
