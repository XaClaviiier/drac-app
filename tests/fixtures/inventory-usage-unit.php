<?php
// Pure PHP + in-memory SQLite check for api/inventory-usage-report.php. No MySQL needed.
require __DIR__ . '/../../api/inventory-usage-report.php';

$checks = 0;
function check(bool $condition, string $message): void {
    global $checks;
    $checks++;
    if (!$condition) { fwrite(STDERR, "FAIL: $message\n"); echo json_encode(['success' => false, 'failed' => $message]); exit(1); }
}

$pdo = new PDO('sqlite::memory:');
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
$pdo->exec('CREATE TABLE items(id TEXT PRIMARY KEY, type TEXT)');
$pdo->exec('CREATE TABLE stock_movements(id TEXT PRIMARY KEY, item_id TEXT, source_warehouse_id TEXT NULL, destination_warehouse_id TEXT NULL,
    quantity INTEGER, movement_type TEXT, reference_type TEXT NULL, is_voided INTEGER DEFAULT 0, occurred_at TEXT NULL, created_at TEXT)');
$pdo->exec("INSERT INTO items VALUES ('I1','Persediaan'),('I2','Persediaan'),('SVC','Jasa')");

$n = 0;
function movement(PDO $pdo, string $item, ?string $src, ?string $dst, int $qty, string $type, ?string $ref, string $when, int $void = 0): void {
    global $n;
    $n++;
    $pdo->prepare('INSERT INTO stock_movements(id,item_id,source_warehouse_id,destination_warehouse_id,quantity,movement_type,reference_type,is_voided,occurred_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
        ->execute(["M$n", $item, $src, $dst, $qty, $type, $ref, $void, $when, $when]);
}

// Cabang A (gudang WA), cabang B (gudang WB).
movement($pdo, 'I1', 'WA', null, 10, 'sale', 'sales_invoice', '2026-11-03 10:00:00');
movement($pdo, 'I1', 'WA', null, 5, 'usage', 'item_usage', '2026-11-10 10:00:00');
movement($pdo, 'I1', null, 'WA', 4, 'reversal', 'sales_invoice', '2026-11-11 10:00:00');
movement($pdo, 'I1', 'WA', null, 99, 'sale', 'sales_invoice', '2026-11-12 10:00:00', 1);      // dibatalkan (void)
movement($pdo, 'I1', null, 'WA', 50, 'receipt', 'goods_receipt', '2026-11-05 10:00:00');       // bukan pemakaian
movement($pdo, 'I1', 'WA', 'WB', 7, 'transfer_send', 'warehouse_transfer', '2026-11-06 10:00:00');
movement($pdo, 'I1', 'WA', null, 3, 'adjustment', 'stock_adjustment', '2026-11-07 10:00:00');
movement($pdo, 'I1', 'WA', null, 2, 'sale', 'sales_invoice', '2026-10-01 10:00:00');           // di luar rentang
movement($pdo, 'I1', 'WB', null, 6, 'sale', 'sales_invoice', '2026-11-04 10:00:00');
movement($pdo, 'I2', 'WA', null, 1, 'sale', 'sales_invoice', '2026-11-30 23:59:59');          // batas akhir inklusif
movement($pdo, 'I2', null, 'WA', 8, 'reversal', 'sales_invoice', '2026-11-20 10:00:00');       // reversal melebihi penjualan
movement($pdo, 'SVC', 'WA', null, 4, 'sale', 'sales_invoice', '2026-11-03 10:00:00');         // jasa, bukan persediaan

movement($pdo, 'I1', null, 'WB', 7, 'transfer_receive', 'warehouse_transfer', '2026-11-08 10:00:00'); // masuk, bukan pemakaian

$warehouses = [
    ['id' => 'WA', 'branchId' => 'A'],
    ['id' => 'WB', 'branchId' => 'B'],
];
$byKey = static function (array $rows): array {
    $map = [];
    foreach ($rows as $row) $map[$row['itemId'] . '|' . $row['branchId']] = $row;
    return $map;
};

$all = $byKey(inventoryUsageReport($pdo, $warehouses, '', '2026-11-01', '2026-11-30'));
check(isset($all['I1|A']) && $all['I1|A']['usedQty'] === 11, 'sale 10 + usage 5 - reversal 4 = 11 for branch A');
check($all['I1|A']['movementCount'] === 2, 'movement count covers sale and usage rows only');
check($all['I1|A']['lastUsedAt'] === '2026-11-10 10:00:00', 'lastUsedAt is the latest sale or usage, not a reversal');
check($all['I1|A']['avgPerWeek'] === 2.6, '11 over 30 days (4.2857 weeks) rounds to 2.6 per week');
check(isset($all['I1|B']) && $all['I1|B']['usedQty'] === 6, 'branch B only sees its own warehouse');
check(!isset($all['SVC|A']), 'service items are ignored');
check(isset($all['I2|A']) && $all['I2|A']['usedQty'] === 0, 'usage never goes negative (reversal larger than sales)');
check(count($all) === 3, 'voided, receipt, transfer, adjustment and out-of-range rows add no extra keys');

$onlyA = inventoryUsageReport($pdo, [$warehouses[0]], '', '2026-11-01', '2026-11-30');
foreach ($onlyA as $row) check($row['branchId'] === 'A', 'restricted warehouse list never leaks branch B');

$one = inventoryUsageReport($pdo, $warehouses, 'WB', '2026-11-01', '2026-11-30');
check(count($one) === 1 && $one[0]['itemId'] === 'I1' && $one[0]['usedQty'] === 6, 'warehouse filter narrows the report');

$oct = $byKey(inventoryUsageReport($pdo, $warehouses, '', '2026-10-01', '2026-10-31'));
check(isset($oct['I1|A']) && $oct['I1|A']['usedQty'] === 2, 'date range is applied');
check(inventoryUsageReport($pdo, [], '', '2026-11-01', '2026-11-30') === [], 'no accessible warehouses yields no rows');

check($all['I1|A']['soldQty'] === 6 && $all['I1|B']['soldQty'] === 6 && $all['I2|A']['soldQty'] === 0, 'soldQty = penjualan dikurangi retur, tanpa pemakaian internal');
$in = $byKey(inventoryInboundReport($pdo, $warehouses, '', '2026-11-01', '2026-11-30'));
check(isset($in['I1|A']) && $in['I1|A']['receivedQty'] === 50 && $in['I1|A']['lastReceivedAt'] === '2026-11-05 10:00:00', 'penerimaan masuk cabang A');
check(isset($in['I1|B']) && $in['I1|B']['receivedQty'] === 7, 'transfer masuk dihitung untuk cabang B');
check(count($in) === 2, 'hanya receipt dan transfer_receive');
check(inventoryInboundReport($pdo, $warehouses, '', '2026-10-01', '2026-10-31') === [], 'rentang tanggal inbound diterapkan');
foreach (inventoryInboundReport($pdo, [$warehouses[0]], '', '2026-11-01', '2026-11-30') as $row) check($row['branchId'] === 'A', 'inbound tidak membocorkan cabang B');

echo json_encode(['success' => true, 'checks' => $checks]);
