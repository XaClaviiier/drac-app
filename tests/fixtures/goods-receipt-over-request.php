<?php
// Pure PHP + in-memory SQLite check: a receipt may not exceed the remaining quantity of its Order Barang.
require __DIR__ . '/../../api/purchase-request.php';

$checks = 0;
function check(bool $condition, string $message): void {
    global $checks;
    $checks++;
    if (!$condition) { fwrite(STDERR, "FAIL: $message\n"); echo json_encode(['success' => false, 'failed' => $message]); exit(1); }
}
function throwsClass(callable $fn): string {
    try { $fn(); } catch (Throwable $e) { return get_class($e); }
    return '';
}

$pdo = new PDO('sqlite::memory:');
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
$pdo->exec('CREATE TABLE purchase_request_items(id TEXT PRIMARY KEY, request_id TEXT, item_id TEXT, requested_qty INTEGER NOT NULL, received_qty INTEGER NOT NULL DEFAULT 0)');
$pdo->exec('CREATE TABLE goods_receipts(id TEXT PRIMARY KEY, request_id TEXT, status TEXT)');
$pdo->exec('CREATE TABLE goods_receipt_items(id INTEGER PRIMARY KEY AUTOINCREMENT, receipt_id TEXT, request_item_id TEXT, qty INTEGER)');
$pdo->exec("INSERT INTO purchase_request_items VALUES ('L1','R1','I1',10,0),('L2','R1','I2',5,0)");
$pdo->exec("INSERT INTO goods_receipts VALUES ('G1','R1','Diterima'),('G2','R1','Draft'),('G3','R1','Batal')");
$pdo->exec("INSERT INTO goods_receipt_items(receipt_id,request_item_id,qty) VALUES ('G1','L1',6),('G2','L1',9),('G3','L1',9)");

$within = fn(?string $receiptId, array $lines) => assertReceiptQuantitiesWithinRequest($pdo, 'R1', $receiptId, $lines);
$exceeded = fn(?string $receiptId, array $lines) => throwsClass(fn() => $within($receiptId, $lines));

check($exceeded(null, [['requestItemId' => 'L1', 'qty' => 4]]) === '', 'exactly the remaining quantity is accepted (draft and cancelled receipts do not count)');
check($exceeded(null, [['requestItemId' => 'L1', 'qty' => 4], ['requestItemId' => 'L2', 'qty' => 5]]) === '', 'each line is checked against its own remainder');
check($exceeded(null, [['requestItemId' => 'L1', 'qty' => 5]]) === 'DomainException', 'one over the remainder is rejected');
check($exceeded(null, [['requestItemId' => 'L2', 'qty' => 6]]) === 'DomainException', 'over the whole requested quantity is rejected');
check($exceeded('G1', [['requestItemId' => 'L1', 'qty' => 10]]) === '', 'editing a receipt does not count its own stored quantity');
check($exceeded('G1', [['requestItemId' => 'L1', 'qty' => 11]]) === 'DomainException', 'editing a receipt cannot exceed the order either');
check($exceeded(null, [['requestItemId' => '', 'qty' => 999]]) === '', 'a line without an order line is not limited');
check($exceeded(null, [['requestItemId' => 'NOPE', 'qty' => 1]]) === 'DomainException', 'a line that is not in the order is rejected');
$status = 0;
try { $within(null, [['requestItemId' => 'L1', 'qty' => 5]]); } catch (DomainException $e) { $status = $e->getCode(); }
check($status === 422, 'rejection uses HTTP 422');

echo json_encode(['success' => true, 'checks' => $checks]);
