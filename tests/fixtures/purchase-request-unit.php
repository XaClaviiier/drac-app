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
    notes TEXT NOT NULL DEFAULT \'\', requested_by TEXT NULL, requested_at TEXT DEFAULT CURRENT_TIMESTAMP, ordered_by TEXT NULL, ordered_at TEXT NULL, closed_at TEXT NULL, close_note TEXT NULL)');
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
$allowed = [['draft', 'submitted'], ['draft', 'cancelled'], ['submitted', 'cancelled'], ['ordered', 'cancelled'], ['partial', 'closed']];
foreach ($allowed as [$from, $to]) check(purchaseRequestTransitionAllowed($from, $to), "$from -> $to is allowed");
foreach ([['draft', 'ordered'], ['draft', 'received'], ['submitted', 'draft'], ['submitted', 'ordered'], ['submitted', 'received'], ['ordered', 'received'], ['ordered', 'submitted'], ['partial', 'cancelled'], ['partial', 'received'], ['submitted', 'closed'], ['ordered', 'closed'], ['draft', 'closed'], ['closed', 'cancelled'], ['closed', 'partial'], ['received', 'cancelled'], ['cancelled', 'draft'], ['received', 'received'], ['draft', 'bogus']] as [$from, $to]) {
    check(!purchaseRequestTransitionAllowed($from, $to), "$from -> $to is rejected");
}

// --- numbering
check(nextPurchaseRequestNumber($pdo, 'A', 'D', '202612') === 'OB-D-202612-0001', 'first number of a branch and month');
check(nextPurchaseRequestNumber($pdo, 'A', 'D', '202612') === 'OB-D-202612-0002', 'second number increments');
check(nextPurchaseRequestNumber($pdo, 'B', 'C', '202612') === 'OB-C-202612-0001', 'another branch has its own counter');
check(nextPurchaseRequestNumber($pdo, 'A', 'D', '202701') === 'OB-D-202701-0001', 'a new month restarts the counter');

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
foreach (['draft', 'submitted'] as $ok) check(purchaseRequestInitialStatus($ok) === $ok, "status awal $ok diterima");
foreach (['ordered', 'partial', 'received', 'cancelled', 'Diajukan', 'x'] as $bad) check(throwsClass(fn() => purchaseRequestInitialStatus($bad)) === 'InvalidArgumentException', "status awal $bad ditolak");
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

// --- Order Barang: penerimaan menentukan jumlah diterima dan status
$pdo->exec("UPDATE purchase_requests SET status='cancelled' WHERE id IN ('R9','R10')");
$pdo->exec('CREATE TABLE goods_receipts(id TEXT PRIMARY KEY, branch_id TEXT, status TEXT, request_id TEXT NULL)');
$pdo->exec('CREATE TABLE goods_receipt_items(id TEXT PRIMARY KEY, receipt_id TEXT, item_id TEXT, qty INTEGER, request_item_id TEXT NULL)');
insertPurchaseRequest($pdo, ['id' => 'O1', 'requestNumber' => 'OB-D-202612-0001', 'branchId' => 'A', 'supplierId' => null, 'notes' => '', 'requestedBy' => 'U1', 'status' => 'submitted'],
    [['itemId' => 'I1', 'quantity' => 10, 'note' => ''], ['itemId' => 'I2', 'quantity' => 5, 'note' => '']]);
$lines = $pdo->query("SELECT id,item_id FROM purchase_request_items WHERE request_id='O1' ORDER BY item_id")->fetchAll();
$l1 = $lines[0]['id']; $l2 = $lines[1]['id'];
$receipt = function(string $id, string $status, array $rows, string $requestId = 'O1') use ($pdo): void {
    $pdo->prepare('INSERT INTO goods_receipts VALUES(?,?,?,?)')->execute([$id, 'A', $status, $requestId]);
    foreach ($rows as $i => [$itemId, $qty, $lineId]) $pdo->prepare('INSERT INTO goods_receipt_items VALUES(?,?,?,?,?)')->execute(["$id-$i", $id, $itemId, $qty, $lineId]);
};
$state = fn(string $id) => $pdo->query("SELECT status, closed_at FROM purchase_requests WHERE id='$id'")->fetch();
$received = fn(string $lineId) => (int)$pdo->query("SELECT received_qty FROM purchase_request_items WHERE id='$lineId'")->fetchColumn();

check(assertReceiptMatchesRequest($pdo, 'O1', 'A', [$l1, $l2]) === null, 'penerimaan cabang sama dengan baris order sendiri diterima');
check(throwsClass(fn() => assertReceiptMatchesRequest($pdo, 'O1', 'B', [$l1])) === 'DomainException', 'penerimaan cabang lain ditolak');
check(throwsClass(fn() => assertReceiptMatchesRequest($pdo, 'O1', 'A', ['bukan-baris-ini'])) === 'DomainException', 'baris dari order lain ditolak');
check(throwsClass(fn() => assertReceiptMatchesRequest($pdo, 'NOPE', 'A', [])) === 'DomainException', 'order tidak ada ditolak');
try { assertReceiptMatchesRequest($pdo, 'O1', 'B', [$l1]); } catch (DomainException $e) { check($e->getCode() === 422, 'kode 422 untuk penerimaan tidak cocok'); }
check(assertPurchaseRequestCancellable($pdo, 'O1') === null, 'order tanpa penerimaan boleh dibatalkan');

$receipt('GR-DRAFT', 'Draft', [['I1', 3, $l1]]);
syncPurchaseRequestReceipts($pdo, 'O1');
check($state('O1')['status'] === 'submitted' && $received($l1) === 0, 'penerimaan Draft tidak dihitung');

$receipt('GR1', 'Diterima', [['I1', 6, $l1]]);
syncPurchaseRequestReceipts($pdo, 'O1');
check($state('O1')['status'] === 'partial' && $received($l1) === 6 && $state('O1')['closed_at'] === null, 'terima sebagian -> partial');
check(openPurchaseRequestQuantities($pdo, ['A'])['A:I1'] === 4, 'sisa order 10-6 = 4 masih terbuka');
check(throwsClass(fn() => assertPurchaseRequestCancellable($pdo, 'O1')) === 'DomainException', 'order yang sudah ada penerimaan tidak bisa dibatalkan');
try { assertPurchaseRequestCancellable($pdo, 'O1'); } catch (DomainException $e) { check($e->getCode() === 409, 'kode 409 saat batal ditolak'); }
check(assertReceiptMatchesRequest($pdo, 'O1', 'A', [$l1]) === null, 'order partial masih bisa diterima');

$receipt('GR2', 'Diterima', [['I1', 4, $l1], ['I2', 5, $l2]]);
syncPurchaseRequestReceipts($pdo, 'O1');
check($state('O1')['status'] === 'received' && $state('O1')['closed_at'] !== null, 'semua baris terpenuhi -> received');
check(!isset(openPurchaseRequestQuantities($pdo, ['A'])['A:I2']), 'order diterima tidak lagi terbuka');
check(throwsClass(fn() => assertReceiptMatchesRequest($pdo, 'O1', 'A', [$l1])) === 'DomainException', 'order diterima tidak bisa ditautkan penerimaan baru');
check(assertReceiptMatchesRequest($pdo, 'O1', 'A', [$l1], false) === null, 'penerimaan lama tetap bisa diedit walau order sudah diterima');
check(throwsClass(fn() => assertReceiptMatchesRequest($pdo, 'O1', 'B', [$l1], false)) === 'DomainException', 'tanpa syarat terbuka, cabang tetap harus sama');
// Draf penerimaan dari order yang kemudian dibatalkan tidak boleh diposting ke order itu.
insertPurchaseRequest($pdo, ['id' => 'OX', 'requestNumber' => 'OB-D-202612-0099', 'branchId' => 'A', 'supplierId' => null, 'notes' => '', 'requestedBy' => 'U1', 'status' => 'cancelled'], [['itemId' => 'I1', 'quantity' => 1, 'note' => '']]);
check(throwsClass(fn() => assertReceiptMatchesRequest($pdo, 'OX', 'A', [], false)) === 'DomainException', 'order dibatalkan menolak penerimaan walau tautannya lama');
$pdo->exec("UPDATE purchase_requests SET status='draft' WHERE id='OX'");
check(throwsClass(fn() => assertReceiptMatchesRequest($pdo, 'OX', 'A', [], false)) === 'DomainException', 'order draf menolak penerimaan walau tautannya lama');
$pdo->exec("DELETE FROM purchase_request_items WHERE request_id='OX'");
$pdo->exec("DELETE FROM purchase_requests WHERE id='OX'");

$pdo->exec("UPDATE goods_receipts SET status='Batal' WHERE id='GR2'");
syncPurchaseRequestReceipts($pdo, 'O1');
check($state('O1')['status'] === 'partial' && $received($l2) === 0 && $state('O1')['closed_at'] === null, 'penerimaan Batal dikeluarkan, status kembali partial');
$pdo->exec("DELETE FROM goods_receipt_items WHERE receipt_id='GR1'");
$pdo->exec("DELETE FROM goods_receipts WHERE id='GR1'");
syncPurchaseRequestReceipts($pdo, 'O1');
check($state('O1')['status'] === 'submitted' && $received($l1) === 0, 'penerimaan dihapus -> kembali diajukan');

insertPurchaseRequest($pdo, ['id' => 'O2', 'requestNumber' => 'OB-D-202612-0002', 'branchId' => 'A', 'supplierId' => null, 'notes' => '', 'requestedBy' => 'U1', 'status' => 'submitted'], [['itemId' => 'I1', 'quantity' => 10, 'note' => '']]);
$o2 = $pdo->query("SELECT id FROM purchase_request_items WHERE request_id='O2'")->fetchColumn();
$receipt('GR3', 'Diterima', [['I1', 12, $o2]], 'O2');
syncPurchaseRequestReceipts($pdo, 'O2');
check($state('O2')['status'] === 'received' && $received($o2) === 12, 'terima lebih dari order -> received');
check(!isset(openPurchaseRequestQuantities($pdo, ['A'])['A:I1']) || openPurchaseRequestQuantities($pdo, ['A'])['A:I1'] >= 0, 'sisa tidak pernah negatif');

insertPurchaseRequest($pdo, ['id' => 'O3', 'requestNumber' => 'OB-D-202612-0003', 'branchId' => 'A', 'supplierId' => null, 'notes' => '', 'requestedBy' => 'U1', 'status' => 'draft'], [['itemId' => 'I1', 'quantity' => 1, 'note' => '']]);
check(throwsClass(fn() => assertReceiptMatchesRequest($pdo, 'O3', 'A', [])) === 'DomainException', 'order draf belum bisa diterima');
syncPurchaseRequestReceipts($pdo, 'O3');
check($state('O3')['status'] === 'draft', 'sinkron tidak menyentuh order draf');

// --- Tutup Order Barang yang baru diterima sebagian (barang tidak tersedia), keterangan wajib
insertPurchaseRequest($pdo, ['id' => 'O4', 'requestNumber' => 'OB-D-202612-0004', 'branchId' => 'A', 'supplierId' => null, 'notes' => '', 'requestedBy' => 'U1', 'status' => 'submitted'],
    [['itemId' => 'I1', 'quantity' => 5, 'note' => ''], ['itemId' => 'I2', 'quantity' => 3, 'note' => '']]);
$o4 = $pdo->query("SELECT id FROM purchase_request_items WHERE request_id='O4' ORDER BY item_id")->fetchAll(PDO::FETCH_COLUMN);
check(throwsClass(fn() => closePurchaseRequest($pdo, 'O4', 'Supplier kosong')) === 'DomainException', 'order tanpa penerimaan tidak bisa ditutup (pakai Batalkan)');
$receipt('GR4', 'Diterima', [['I1', 2, $o4[0]]], 'O4');
syncPurchaseRequestReceipts($pdo, 'O4');
check($state('O4')['status'] === 'partial', 'O4 diterima sebagian');
foreach (['', '   ', str_repeat('x', 256)] as $badNote) check(throwsClass(fn() => closePurchaseRequest($pdo, 'O4', $badNote)) === 'InvalidArgumentException', 'keterangan tutup ' . strlen($badNote) . ' karakter ditolak');
try { closePurchaseRequest($pdo, 'O2', 'x'); check(false, 'order diterima tidak bisa ditutup'); } catch (DomainException $e) { check($e->getCode() === 409, 'tutup order diterima -> 409'); }
$openBefore = openPurchaseRequestQuantities($pdo, ['A']);
closePurchaseRequest($pdo, 'O4', '  Freon kosong di supplier ');
$closed = $pdo->query("SELECT status, closed_at, close_note FROM purchase_requests WHERE id='O4'")->fetch();
check($closed['status'] === 'closed' && $closed['closed_at'] !== null && $closed['close_note'] === 'Freon kosong di supplier', 'order ditutup dengan keterangan');
$openAfter = openPurchaseRequestQuantities($pdo, ['A']);
check(($openBefore['A:I2'] ?? 0) - ($openAfter['A:I2'] ?? 0) === 3 && ($openBefore['A:I1'] ?? 0) - ($openAfter['A:I1'] ?? 0) === 3, 'sisa order ditutup tidak lagi dihitung Sudah Dipesan');
check(throwsClass(fn() => assertReceiptMatchesRequest($pdo, 'O4', 'A', [$o4[1]])) === 'DomainException', 'order ditutup tidak bisa diterima lagi');
check(assertReceiptMatchesRequest($pdo, 'O4', 'A', [$o4[0]], false) === null, 'penerimaan lama order ditutup tetap bisa diedit');
syncPurchaseRequestReceipts($pdo, 'O4');
check($state('O4')['status'] === 'closed' && $state('O4')['closed_at'] !== null, 'sinkron ulang tidak membuka kembali order ditutup');
$fetched = fetchPurchaseRequests($pdo, ['A'], [], 'O4')[0];
check($fetched['closeNote'] === 'Freon kosong di supplier' && $fetched['items'][1]['remainingQuantity'] === 3, 'detail membawa keterangan tutup dan barang yang kurang');
check(fetchPurchaseRequests($pdo, ['A'], [], 'O2')[0]['closeNote'] === null, 'order lain tanpa keterangan tutup');

// --- tanggal order dipilih pengguna (seperti Terima Barang)
check(purchaseRequestDate('', '2026-12-11') === '2026-12-11', 'tanggal kosong memakai hari ini');
check(purchaseRequestDate(null, '2026-12-11') === '2026-12-11', 'tanggal tidak dikirim memakai hari ini');
check(purchaseRequestDate(' 2026-12-01 ', '2026-12-11') === '2026-12-01', 'tanggal lampau diterima');
check(purchaseRequestDate('2026-12-11', '2026-12-11') === '2026-12-11', 'hari ini diterima');
foreach (['2026-12-12', '2026-02-30', '11/12/2026', '2026-12-1', 'abc', '20261211'] as $bad) {
    check(throwsClass(fn() => purchaseRequestDate($bad, '2026-12-11')) === 'InvalidArgumentException', 'tanggal ' . $bad . ' ditolak');
}
insertPurchaseRequest($pdo, ['id' => 'D1', 'requestNumber' => 'OB-D-202611-0001', 'branchId' => 'A', 'supplierId' => null, 'notes' => '', 'requestedBy' => 'U1', 'requestedAt' => '2026-11-28 10:15:00'], [['itemId' => 'I1', 'quantity' => 1, 'note' => '']]);
check(fetchPurchaseRequests($pdo, ['A'], [], 'D1')[0]['requestedAt'] === '2026-11-28 10:15:00', 'tanggal pilihan disimpan sebagai requested_at');

echo json_encode(['success' => true, 'checks' => $checks]);
