import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('purchase requests: item validation, status rules, numbering, scoping and open quantities (SQLite)', () => {
  const output = execFileSync('php', ['tests/fixtures/purchase-request-unit.php'], { encoding: 'utf8', timeout: 60000 });
  const result = JSON.parse(output);
  assert.equal(result.success, true, output);
  assert.ok(result.checks >= 45, output);
});

test('creating a request with status ordered requires request:order before the transaction', () => {
  const endpoint = readFileSync('api/endpoints/purchase-requests.php', 'utf8');
  assert.ok(endpoint.includes("purchaseRequestInitialStatus($input['status'] ?? '')"));
  assert.ok(endpoint.includes("$initialStatus === 'ordered' && !authenticatedUserHasPermission($pdo, $actor, 'request:order')"));
  assert.ok(endpoint.indexOf("$initialStatus === 'ordered'") < endpoint.indexOf('insertPurchaseRequest('), 'cek izin sebelum insert');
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
