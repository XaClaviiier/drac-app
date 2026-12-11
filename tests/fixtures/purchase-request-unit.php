<?php
// Pure PHP + in-memory SQLite check for api/purchase-request.php. No MySQL needed.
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
$pdo->exec('CREATE TABLE items(id TEXT PRIMARY KEY, code TEXT, name TEXT, unit TEXT, type TEXT)');
$pdo->exec('CREATE TABLE branches(id TEXT PRIMARY KEY, code TEXT, name TEXT)');
$pdo->exec('CREATE TABLE suppliers(id TEXT PRIMARY KEY, name TEXT)');
$pdo->exec('CREATE TABLE users(id TEXT PRIMARY KEY, name TEXT)');
$pdo->exec('CREATE TABLE purchase_requests(id TEXT PRIMARY KEY, request_number TEXT UNIQUE, branch_id TEXT, supplier_id TEXT NULL, status TEXT NOT NULL DEFAULT \'draft\',
    notes TEXT NOT NULL DEFAULT \'\', requested_by TEXT NULL, requested_at TEXT DEFAULT CURRENT_TIMESTAMP, ordered_by TEXT NULL, ordered_at TEXT NULL, closed_at TEXT NULL)');
$pdo->exec('CREATE TABLE purchase_request_items(id TEXT PRIMARY KEY, request_id TEXT, item_id TEXT, requested_qty INTEGER NOT NULL, received_qty INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT \'\')');
$pdo->exec('CREATE TABLE purchase_request_sequences(branch_id TEXT, period TEXT, last_number INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(branch_id, period))');
$pdo->exec("INSERT INTO items VALUES ('I1','K-1','Kompresor','PCS','Persediaan'),('I2','K-2','Freon','KG','Persediaan'),('SVC','J-1','Jasa Servis','JASA','Jasa')");
$pdo->exec("INSERT INTO branches VALUES ('A','D','Cabang Perintis'),('B','C','Cabang Cakalang')");
$pdo->exec("INSERT INTO suppliers VALUES ('S1','PT Dingin')");
$pdo->exec("INSERT INTO users VALUES ('U1','Budi')");

// --- parsePurchaseRequestItems
$items = parsePurchaseRequestItems($pdo, [['itemId' => 'I1', 'quantity' => 3, 'note' => ' merk Denso '], ['itemId' => 'I2', 'quantity' => '2']]);
check($items === [['itemId' => 'I1', 'quantity' => 3, 'note' => 'merk Denso'], ['itemId' => 'I2', 'quantity' => 2, 'note' => '']], 'valid items are normalised');
foreach ([0, -1, 1.5, 'abc', '', null, 1000001] as $bad) {
    check(throwsClass(fn() => parsePurchaseRequestItems($pdo, [['itemId' => 'I1', 'quantity' => $bad]])) === 'InvalidArgumentException', 'quantity ' . json_encode($bad) . ' is rejected');
}
check(throwsClass(fn() => parsePurchaseRequestItems($pdo, [])) === 'InvalidArgumentException', 'empty request is rejected');
check(throwsClass(fn() => parsePurchaseRequestItems($pdo, 'x')) === 'InvalidArgumentException', 'non-array items are rejected');
check(throwsClass(fn() => parsePurchaseRequestItems($pdo, [['itemId' => 'I1', 'quantity' => 1], ['itemId' => 'I1', 'quantity' => 2]])) === 'InvalidArgumentException', 'duplicate item is rejected');
check(throwsClass(fn() => parsePurchaseRequestItems($pdo, [['itemId' => 'NOPE', 'quantity' => 1]])) === 'InvalidArgumentException', 'unknown item is rejected');
check(throwsClass(fn() => parsePurchaseRequestItems($pdo, [['itemId' => 'SVC', 'quantity' => 1]])) === 'InvalidArgumentException', 'service item is rejected');
check(throwsClass(fn() => parsePurchaseRequestItems($pdo, [['itemId' => 'I1', 'quantity' => 1, 'note' => str_repeat('x', 256)]])) === 'InvalidArgumentException', 'note over 255 chars is rejected');

// --- transitions
$allowed = [['draft', 'submitted'], ['draft', 'cancelled'], ['submitted', 'ordered'], ['submitted', 'cancelled'], ['ordered', 'received'], ['ordered', 'cancelled']];
foreach ($allowed as [$from, $to]) check(purchaseRequestTransitionAllowed($from, $to), "$from -> $to is allowed");
foreach ([['draft', 'ordered'], ['draft', 'received'], ['submitted', 'draft'], ['submitted', 'received'], ['ordered', 'submitted'], ['received', 'cancelled'], ['cancelled', 'draft'], ['received', 'received'], ['draft', 'bogus']] as [$from, $to]) {
    check(!purchaseRequestTransitionAllowed($from, $to), "$from -> $to is rejected");
}
check(purchaseRequestStatusNeedsOrderPermission('ordered') && purchaseRequestStatusNeedsOrderPermission('received') && !purchaseRequestStatusNeedsOrderPermission('submitted') && !purchaseRequestStatusNeedsOrderPermission('cancelled'), 'only ordered and received need the order permission');

// --- numbering
check(nextPurchaseRequestNumber($pdo, 'A', 'D', '202612') === 'PO-D-202612-0001', 'first number of a branch and month');
check(nextPurchaseRequestNumber($pdo, 'A', 'D', '202612') === 'PO-D-202612-0002', 'second number increments');
check(nextPurchaseRequestNumber($pdo, 'B', 'C', '202612') === 'PO-C-202612-0001', 'another branch has its own counter');
check(nextPurchaseRequestNumber($pdo, 'A', 'D', '202701') === 'PO-D-202701-0001', 'a new month restarts the counter');

// --- insert + fetch
insertPurchaseRequest($pdo, ['id' => 'R1', 'requestNumber' => 'PR-D-202612-0001', 'branchId' => 'A', 'supplierId' => 'S1', 'notes' => 'Mingguan', 'requestedBy' => 'U1'], $items);
insertPurchaseRequest($pdo, ['id' => 'R2', 'requestNumber' => 'PR-C-202612-0001', 'branchId' => 'B', 'supplierId' => null, 'notes' => '', 'requestedBy' => 'U1'], [['itemId' => 'I1', 'quantity' => 4, 'note' => '']]);
$one = fetchPurchaseRequests($pdo, ['A', 'B'], [], 'R1');
check(count($one) === 1 && $one[0]['requestNumber'] === 'PR-D-202612-0001' && $one[0]['branchName'] === 'Cabang Perintis' && $one[0]['supplierName'] === 'PT Dingin' && $one[0]['requestedByName'] === 'Budi', 'detail joins branch, supplier and user names');
check($one[0]['status'] === 'draft' && count($one[0]['items']) === 2 && $one[0]['items'][0]['code'] === 'K-1' && $one[0]['items'][0]['quantity'] === 3 && $one[0]['items'][0]['unit'] === 'PCS', 'detail carries items with code, unit and quantity');
check(fetchPurchaseRequests($pdo, ['B'], [], 'R1') === [], 'a request of another branch is invisible');
check(count(fetchPurchaseRequests($pdo, ['A', 'B'], [])) === 2, 'list returns every accessible request');
check(count(fetchPurchaseRequests($pdo, ['A', 'B'], ['branchId' => 'B'])) === 1, 'list can filter by branch');
check(fetchPurchaseRequests($pdo, ['A'], ['branchId' => 'B']) === [], 'branch filter cannot widen access');
check(fetchPurchaseRequests($pdo, [], []) === [], 'no accessible branches yields nothing');

replacePurchaseRequestItems($pdo, 'R1', [['itemId' => 'I2', 'quantity' => 9, 'note' => 'x']]);
$after = fetchPurchaseRequests($pdo, ['A'], [], 'R1')[0];
check(count($after['items']) === 1 && $after['items'][0]['itemId'] === 'I2' && $after['items'][0]['quantity'] === 9, 'replace swaps the item set');

// --- open quantities
check(openPurchaseRequestQuantities($pdo, ['A', 'B']) === [], 'draft requests are not on order');
$pdo->exec("UPDATE purchase_requests SET status='submitted' WHERE id='R1'");
$pdo->exec("UPDATE purchase_requests SET status='ordered' WHERE id='R2'");
$pdo->exec("UPDATE purchase_request_items SET received_qty=1 WHERE request_id='R2'");
check(openPurchaseRequestQuantities($pdo, ['A', 'B']) === ['A:I2' => 9, 'B:I1' => 3], 'submitted and ordered count, minus what was received');
check(openPurchaseRequestQuantities($pdo, ['A']) === ['A:I2' => 9], 'quantities are limited to accessible branches');
$pdo->exec("UPDATE purchase_requests SET status='received' WHERE id='R2'");
$pdo->exec("UPDATE purchase_requests SET status='cancelled' WHERE id='R1'");
check(openPurchaseRequestQuantities($pdo, ['A', 'B']) === [], 'received and cancelled requests are no longer on order');
check(openPurchaseRequestQuantities($pdo, []) === [], 'no accessible branches yields nothing');

check(purchaseRequestInitialStatus('') === 'draft' && purchaseRequestInitialStatus(null) === 'draft', 'status awal kosong = draft');
foreach (['draft', 'submitted', 'ordered'] as $ok) check(purchaseRequestInitialStatus($ok) === $ok, "status awal $ok diterima");
foreach (['received', 'cancelled', 'Diajukan', 'x'] as $bad) check(throwsClass(fn() => purchaseRequestInitialStatus($bad)) === 'InvalidArgumentException', "status awal $bad ditolak");
insertPurchaseRequest($pdo, ['id' => 'R9', 'requestNumber' => 'PO-D-202612-0009', 'branchId' => 'A', 'supplierId' => 'S1', 'notes' => '', 'requestedBy' => 'U1', 'status' => 'ordered'], $items);
$nine = $pdo->query("SELECT status, ordered_by, ordered_at FROM purchase_requests WHERE id='R9'")->fetch();
check($nine['status'] === 'ordered' && $nine['ordered_by'] === 'U1' && $nine['ordered_at'] !== null, 'insert dengan status ordered mengisi ordered_by/at');
insertPurchaseRequest($pdo, ['id' => 'R10', 'requestNumber' => 'PO-D-202612-0010', 'branchId' => 'A', 'supplierId' => null, 'notes' => '', 'requestedBy' => 'U1', 'status' => 'submitted'], $items);
check($pdo->query("SELECT status FROM purchase_requests WHERE id='R10'")->fetchColumn() === 'submitted', 'insert dengan status submitted');

// Peminta: akun aktif yang bertugas di cabang PO (pemilik boleh di semua cabang).
$pdo->exec('ALTER TABLE users ADD COLUMN branch_id TEXT');
$pdo->exec('ALTER TABLE users ADD COLUMN is_active INTEGER DEFAULT 1');
$pdo->exec('ALTER TABLE users ADD COLUMN is_owner INTEGER DEFAULT 0');
$pdo->exec('CREATE TABLE user_branch_access(user_id TEXT, branch_id TEXT)');
$pdo->exec("INSERT INTO users(id,name,branch_id,is_active,is_owner) VALUES ('T1','Teknisi A','A',1,0),('T2','Teknisi B','B',1,0),('T3','Nonaktif','A',0,0),('O1','Pemilik',NULL,1,1),('T4','Akses A','B',1,0)");
$pdo->exec("INSERT INTO user_branch_access VALUES ('T4','A')");
check(purchaseRequestRequesterId($pdo, '', 'T1', 'A') === 'T1', 'peminta kosong = akun yang membuat');
check(purchaseRequestRequesterId($pdo, 'T1', 'O1', 'A') === 'T1', 'teknisi cabang A boleh jadi peminta PO cabang A');
check(purchaseRequestRequesterId($pdo, 'O1', 'T1', 'A') === 'O1', 'pemilik boleh di semua cabang');
check(purchaseRequestRequesterId($pdo, 'T4', 'T1', 'A') === 'T4', 'akses cabang tambahan dihitung');
foreach (['T2', 'T3', 'XX'] as $bad) check(throwsClass(fn() => purchaseRequestRequesterId($pdo, $bad, 'T1', 'A')) === 'InvalidArgumentException', "peminta $bad ditolak untuk cabang A");

echo json_encode(['success' => true, 'checks' => $checks]);
