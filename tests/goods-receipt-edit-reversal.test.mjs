import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const receipts = readFileSync('api/endpoints/goods-receipts.php', 'utf8');
const put = receipts.slice(receipts.indexOf("case 'PUT':"), receipts.indexOf("case 'DELETE':"));

test('PUT reverses the old received stock like DELETE does, allowing a negative balance', () => {
  const block = put.slice(put.indexOf('if ($stockImpactChanged && $wasReceived)'), put.indexOf('if($stockImpactChanged)$pdo->prepare("UPDATE stock_movements SET is_voided=1'));
  assert.match(block, /adjustWarehouseStockAllowNegative\(\$pdo,\$oldWarehouseId,\$oldBranchId,\$i\['item_id'\],-\(int\)\$i\['qty'\]\)/);
  assert.doesNotMatch(block, /adjustWarehouseStock\(/);
});
