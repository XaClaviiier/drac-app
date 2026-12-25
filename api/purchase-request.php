<?php
// Order Barang: pesanan internal cabang. Tidak menjadi PO; dipenuhi lewat Penerimaan Barang.
// Logika inti di sini (tanpa bergantung pada router) supaya bisa diuji dengan SQLite.

const PURCHASE_REQUEST_MAX_QUANTITY = 1000000;
const PURCHASE_REQUEST_MAX_ITEMS = 200;
// Transisi manual. Diterima Sebagian dan Diterima hanya diturunkan dari penerimaan barang.
// 'ordered' adalah status lama (dulu "Dipesan"): masih terbuka, hanya bisa dibatalkan.
// Diterima Sebagian boleh ditutup (barang tidak tersedia) dengan keterangan; sisanya tidak lagi dinanti.
const PURCHASE_REQUEST_TRANSITIONS = [
    'draft' => ['submitted', 'cancelled'],
    'submitted' => ['cancelled'],
    'ordered' => ['cancelled'],
    'partial' => ['closed'],
    'received' => [],
    'closed' => [],
    'cancelled' => [],
];
const PURCHASE_REQUEST_OPEN_STATUSES = ['submitted', 'ordered', 'partial'];

function ensurePurchaseRequestSchema(PDO $pdo): void {
    runVersionedApiBootstrap($pdo, 'purchase_requests_v1', static function(PDO $pdo): void {
        $pdo->exec("CREATE TABLE IF NOT EXISTS purchase_requests (
            id VARCHAR(64) NOT NULL PRIMARY KEY,
            request_number VARCHAR(40) NOT NULL UNIQUE,
            branch_id VARCHAR(20) NOT NULL,
            supplier_id VARCHAR(64) NULL,
            status VARCHAR(12) NOT NULL DEFAULT 'draft',
            notes VARCHAR(255) NOT NULL DEFAULT '',
            requested_by VARCHAR(20) NULL,
            requested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            ordered_by VARCHAR(20) NULL,
            ordered_at TIMESTAMP NULL,
            closed_at TIMESTAMP NULL,
            INDEX idx_purchase_request_branch_status (branch_id, status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        $pdo->exec("CREATE TABLE IF NOT EXISTS purchase_request_items (
            id VARCHAR(70) NOT NULL PRIMARY KEY,
            request_id VARCHAR(64) NOT NULL,
            item_id VARCHAR(20) NOT NULL,
            requested_qty INT NOT NULL,
            received_qty INT NOT NULL DEFAULT 0,
            note VARCHAR(255) NOT NULL DEFAULT '',
            INDEX idx_purchase_request_items_request (request_id),
            INDEX idx_purchase_request_items_item (item_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        $pdo->exec("CREATE TABLE IF NOT EXISTS purchase_request_sequences (
            branch_id VARCHAR(20) NOT NULL,
            period CHAR(6) NOT NULL,
            last_number INT UNSIGNED NOT NULL DEFAULT 0,
            PRIMARY KEY (branch_id, period)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    });
}

function purchaseRequestCollate(PDO $pdo): string {
    return $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' COLLATE utf8mb4_unicode_ci' : '';
}

/** Status saat dibuat: Draf (bawaan) atau Diajukan. */
function purchaseRequestInitialStatus(mixed $raw): string {
    $status = trim((string)($raw ?? ''));
    if ($status === '') return 'draft';
    if (!in_array($status, ['draft', 'submitted'], true)) throw new InvalidArgumentException('Status awal Order Barang tidak valid');
    return $status;
}

/**
 * Peminta PO: kosong berarti akun yang membuat. Selain itu harus akun aktif yang bertugas
 * di cabang PO (cabang utama atau akses cabang), atau pemilik.
 */
function purchaseRequestRequesterId(PDO $pdo, mixed $raw, string $actorId, string $branchId): string {
    $requesterId = trim((string)($raw ?? ''));
    if ($requesterId === '') return $actorId;
    $stmt = $pdo->prepare('SELECT id,branch_id,is_active,is_owner FROM users WHERE id=? LIMIT 1');
    $stmt->execute([$requesterId]);
    $user = $stmt->fetch();
    if (!$user || !(bool)$user['is_active']) throw new InvalidArgumentException('Peminta tidak valid');
    if ((bool)$user['is_owner'] || (string)($user['branch_id'] ?? '') === $branchId) return (string)$user['id'];
    $access = $pdo->prepare('SELECT 1 FROM user_branch_access WHERE user_id=? AND branch_id=? LIMIT 1');
    $access->execute([$requesterId, $branchId]);
    if (!$access->fetchColumn()) throw new InvalidArgumentException('Peminta tidak bertugas di cabang ini');
    return (string)$user['id'];
}

function purchaseRequestTransitionAllowed(string $from, string $to): bool {
    return in_array($to, PURCHASE_REQUEST_TRANSITIONS[$from] ?? [], true);
}

/**
 * Validasi baris barang dari klien: barang persediaan yang ada, tanpa duplikat, jumlah bulat 1..1.000.000.
 * @return list<array{itemId:string,quantity:int,note:string}>
 */
function parsePurchaseRequestItems(PDO $pdo, mixed $input): array {
    if (!is_array($input) || !$input) throw new InvalidArgumentException('Order Barang wajib memuat minimal satu barang');
    if (count($input) > PURCHASE_REQUEST_MAX_ITEMS) throw new InvalidArgumentException('Satu permintaan maksimal ' . PURCHASE_REQUEST_MAX_ITEMS . ' barang');
    $rows = [];
    $seen = [];
    foreach ($input as $entry) {
        if (!is_array($entry)) throw new InvalidArgumentException('Baris barang tidak valid');
        $itemId = trim((string)($entry['itemId'] ?? ''));
        if ($itemId === '') throw new InvalidArgumentException('Barang wajib dipilih');
        if (isset($seen[$itemId])) throw new InvalidArgumentException('Barang tidak boleh duplikat dalam satu permintaan');
        $seen[$itemId] = true;
        $quantity = $entry['quantity'] ?? null;
        if (is_string($quantity) && preg_match('/^\d{1,9}$/', trim($quantity))) $quantity = (int)trim($quantity);
        if (!is_int($quantity) || $quantity < 1 || $quantity > PURCHASE_REQUEST_MAX_QUANTITY) {
            throw new InvalidArgumentException('Jumlah barang harus bilangan bulat antara 1 dan ' . PURCHASE_REQUEST_MAX_QUANTITY);
        }
        $note = trim((string)($entry['note'] ?? ''));
        if (mb_strlen($note) > 255) throw new InvalidArgumentException('Catatan barang maksimal 255 karakter');
        $rows[] = ['itemId' => $itemId, 'quantity' => $quantity, 'note' => $note];
    }
    $marks = implode(',', array_fill(0, count($rows), '?'));
    $stmt = $pdo->prepare("SELECT id FROM items WHERE type='Persediaan' AND id IN ($marks)");
    $stmt->execute(array_column($rows, 'itemId'));
    $valid = array_fill_keys(array_map('strval', $stmt->fetchAll(PDO::FETCH_COLUMN)), true);
    foreach ($rows as $row) {
        if (!isset($valid[$row['itemId']])) throw new InvalidArgumentException('Hanya barang persediaan yang dapat diminta');
    }
    return $rows;
}

/** Nomor OB-<kode cabang>-YYYYMM-0001. Panggil di dalam transaksi pembuatan permintaan. */
function nextPurchaseRequestNumber(PDO $pdo, string $branchId, string $branchCode, string $period): string {
    if (!preg_match('/^\d{6}$/', $period)) throw new InvalidArgumentException('Periode nomor permintaan tidak valid');
    $update = $pdo->prepare('UPDATE purchase_request_sequences SET last_number=last_number+1 WHERE branch_id=? AND period=?');
    $update->execute([$branchId, $period]);
    if ($update->rowCount() === 0) {
        try {
            $pdo->prepare('INSERT INTO purchase_request_sequences(branch_id,period,last_number) VALUES(?,?,1)')->execute([$branchId, $period]);
        } catch (PDOException $error) {
            // Permintaan lain membuat baris yang sama lebih dulu: naikkan nomornya.
            $update->execute([$branchId, $period]);
            if ($update->rowCount() === 0) throw $error;
        }
    }
    $select = $pdo->prepare('SELECT last_number FROM purchase_request_sequences WHERE branch_id=? AND period=?');
    $select->execute([$branchId, $period]);
    $code = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $branchCode)) ?: 'X';
    return sprintf('OB-%s-%s-%04d', $code, $period, (int)$select->fetchColumn());
}

/** Tanggal Order Barang (YYYY-MM-DD). Kosong berarti hari ini; tanggal setelah hari ini ditolak. */
function purchaseRequestDate(mixed $raw, string $today): string {
    $value = trim((string)($raw ?? ''));
    if ($value === '') return $today;
    $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
    if (!$parsed || $parsed->format('Y-m-d') !== $value) throw new InvalidArgumentException('Tanggal Order Barang tidak valid');
    if ($value > $today) throw new InvalidArgumentException('Tanggal Order Barang tidak boleh setelah hari ini');
    return $value;
}

/**
 * @param array{id:string,requestNumber:string,branchId:string,supplierId:?string,notes:string,requestedBy:?string,status?:string,requestedAt?:string} $header
 * @param list<array{itemId:string,quantity:int,note:string}> $items hasil parsePurchaseRequestItems
 */
function insertPurchaseRequest(PDO $pdo, array $header, array $items): void {
    $status = $header['status'] ?? 'draft';
    $orderedAt = $status === 'ordered' ? date('Y-m-d H:i:s') : null;
    $requestedAt = $header['requestedAt'] ?? date('Y-m-d H:i:s');
    $pdo->prepare('INSERT INTO purchase_requests(id,request_number,branch_id,supplier_id,status,notes,requested_by,requested_at,ordered_by,ordered_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
        ->execute([$header['id'], $header['requestNumber'], $header['branchId'], $header['supplierId'], $status, $header['notes'], $header['requestedBy'], $requestedAt, $orderedAt === null ? null : $header['requestedBy'], $orderedAt]);
    replacePurchaseRequestItems($pdo, $header['id'], $items);
}

/** @param list<array{itemId:string,quantity:int,note:string}> $items */
function replacePurchaseRequestItems(PDO $pdo, string $requestId, array $items): void {
    $pdo->prepare('DELETE FROM purchase_request_items WHERE request_id=?')->execute([$requestId]);
    $insert = $pdo->prepare('INSERT INTO purchase_request_items(id,request_id,item_id,requested_qty,received_qty,note) VALUES(?,?,?,?,0,?)');
    foreach (array_values($items) as $index => $item) {
        $insert->execute([sprintf('%s-%03d', $requestId, $index + 1), $requestId, $item['itemId'], $item['quantity'], $item['note']]);
    }
}

/**
 * Permintaan yang boleh dilihat aktor, beserta barangnya.
 * @param list<string> $branchIds cabang yang boleh diakses aktor
 * @param array{status?:string,branchId?:string} $filters
 * @return list<array<string,mixed>>
 */
function fetchPurchaseRequests(PDO $pdo, array $branchIds, array $filters = [], ?string $id = null): array {
    $branchIds = array_values(array_map('strval', $branchIds));
    if (!$branchIds) return [];
    $c = purchaseRequestCollate($pdo);
    $where = ['r.branch_id IN (' . implode(',', array_fill(0, count($branchIds), '?')) . ')'];
    $params = $branchIds;
    if ($id !== null) { $where[] = 'r.id=?'; $params[] = $id; }
    if (!empty($filters['status'])) { $where[] = 'r.status=?'; $params[] = (string)$filters['status']; }
    if (!empty($filters['branchId'])) { $where[] = 'r.branch_id=?'; $params[] = (string)$filters['branchId']; }
    $stmt = $pdo->prepare("SELECT r.id,r.request_number,r.branch_id,b.name AS branch_name,r.supplier_id,s.name AS supplier_name,r.status,r.notes,
            r.requested_by,u.name AS requested_by_name,r.requested_at,r.ordered_by,ou.name AS ordered_by_name,r.ordered_at,r.closed_at,r.close_note
        FROM purchase_requests r
        JOIN branches b ON b.id=r.branch_id$c
        LEFT JOIN suppliers s ON s.id=r.supplier_id$c
        LEFT JOIN users u ON u.id=r.requested_by$c
        LEFT JOIN users ou ON ou.id=r.ordered_by$c
        WHERE " . implode(' AND ', $where) . ' ORDER BY r.requested_at DESC, r.request_number DESC LIMIT 500');
    $stmt->execute($params);
    $requests = [];
    foreach ($stmt->fetchAll() as $row) {
        $requests[(string)$row['id']] = [
            'id' => (string)$row['id'], 'requestNumber' => $row['request_number'],
            'branchId' => (string)$row['branch_id'], 'branchName' => $row['branch_name'],
            'supplierId' => $row['supplier_id'] === null ? null : (string)$row['supplier_id'], 'supplierName' => $row['supplier_name'],
            'status' => $row['status'], 'notes' => $row['notes'],
            'requestedBy' => $row['requested_by'], 'requestedByName' => $row['requested_by_name'], 'requestedAt' => $row['requested_at'],
            'orderedBy' => $row['ordered_by'], 'orderedByName' => $row['ordered_by_name'], 'orderedAt' => $row['ordered_at'],
            'closedAt' => $row['closed_at'], 'closeNote' => $row['close_note'] ?? null, 'items' => [],
        ];
    }
    if (!$requests) return [];
    $ids = array_keys($requests);
    foreach (array_chunk($ids, 500) as $chunk) {
        $itemStmt = $pdo->prepare('SELECT pri.id,pri.request_id,pri.item_id,i.code,i.name,i.unit,pri.requested_qty,pri.received_qty,pri.note
            FROM purchase_request_items pri JOIN items i ON i.id=pri.item_id' . $c . '
            WHERE pri.request_id IN (' . implode(',', array_fill(0, count($chunk), '?')) . ') ORDER BY pri.id');
        $itemStmt->execute($chunk);
        foreach ($itemStmt->fetchAll() as $item) {
            $requests[(string)$item['request_id']]['items'][] = [
                'id' => (string)$item['id'], 'itemId' => (string)$item['item_id'], 'code' => $item['code'], 'name' => $item['name'],
                'unit' => $item['unit'], 'quantity' => (int)$item['requested_qty'], 'receivedQuantity' => (int)$item['received_qty'],
                'remainingQuantity' => max(0, (int)$item['requested_qty'] - (int)$item['received_qty']), 'note' => $item['note'],
            ];
        }
    }
    return array_values($requests);
}

/**
 * Jumlah yang masih dalam pesanan (diajukan atau dipesan, dikurangi yang sudah diterima), kunci "cabang:barang".
 * @param list<string> $branchIds
 * @return array<string,int>
 */
function openPurchaseRequestQuantities(PDO $pdo, array $branchIds): array {
    $branchIds = array_values(array_map('strval', $branchIds));
    if (!$branchIds) return [];
    $stmt = $pdo->prepare("SELECT r.branch_id,pri.item_id,pri.requested_qty,pri.received_qty
        FROM purchase_requests r JOIN purchase_request_items pri ON pri.request_id=r.id
        WHERE r.status IN ('submitted','ordered','partial') AND r.branch_id IN (" . implode(',', array_fill(0, count($branchIds), '?')) . ')');
    $stmt->execute($branchIds);
    $result = [];
    foreach ($stmt->fetchAll() as $row) {
        $key = $row['branch_id'] . ':' . $row['item_id'];
        $result[$key] = ($result[$key] ?? 0) + max(0, (int)$row['requested_qty'] - (int)$row['received_qty']);
    }
    ksort($result);
    return array_filter($result, fn($quantity) => $quantity > 0);
}

/** Kolom penghubung penerimaan barang ke Order Barang (aditif, aman diulang). */
function ensurePurchaseRequestReceiptLinks(PDO $pdo): void {
    runVersionedApiBootstrap($pdo, 'purchase_request_receipts_v1', static function(PDO $pdo): void {
        ensureTableColumn($pdo, 'goods_receipts', 'request_id', 'VARCHAR(64) NULL');
        ensureTableColumn($pdo, 'goods_receipt_items', 'request_item_id', 'VARCHAR(70) NULL');
    });
    runVersionedApiBootstrap($pdo, 'purchase_requests_close_note_v1', static function(PDO $pdo): void {
        ensureTableColumn($pdo, 'purchase_requests', 'close_note', 'VARCHAR(255) NULL');
    });
}

/**
 * Penerimaan hanya boleh merujuk Order Barang terbuka di cabang yang sama, dan baris order miliknya sendiri.
 * $requireOpen=false untuk mengedit penerimaan yang sudah tertaut (order boleh sudah Diterima).
 * @param list<string> $requestItemIds
 */
function assertReceiptMatchesRequest(PDO $pdo, string $requestId, string $branchId, array $requestItemIds, bool $requireOpen = true): void {
    $stmt = $pdo->prepare('SELECT branch_id,status FROM purchase_requests WHERE id=? LIMIT 1');
    $stmt->execute([$requestId]);
    $request = $stmt->fetch();
    if (!$request) throw new DomainException('Order Barang tidak ditemukan', 422);
    if ((string)$request['branch_id'] !== $branchId) throw new DomainException('Order Barang milik cabang lain', 422);
    // Tautan lama boleh tetap dipakai saat order sudah Diterima, tetapi tidak untuk order draf atau dibatalkan.
    if (!$requireOpen && in_array((string)$request['status'], ['draft', 'cancelled'], true)) throw new DomainException('Order Barang sudah dibatalkan atau belum diajukan', 422);
    if ($requireOpen && !in_array((string)$request['status'], PURCHASE_REQUEST_OPEN_STATUSES, true)) throw new DomainException('Order Barang tidak sedang terbuka untuk diterima', 422);
    $requestItemIds = array_values(array_unique(array_filter(array_map('strval', $requestItemIds), fn($id) => $id !== '')));
    if (!$requestItemIds) return;
    $lines = $pdo->prepare('SELECT id FROM purchase_request_items WHERE request_id=?');
    $lines->execute([$requestId]);
    $own = array_fill_keys(array_map('strval', $lines->fetchAll(PDO::FETCH_COLUMN)), true);
    foreach ($requestItemIds as $lineId) {
        if (!isset($own[$lineId])) throw new DomainException('Baris barang bukan milik Order Barang ini', 422);
    }
}

/**
 * Jumlah penerimaan tidak boleh melebihi sisa tiap baris Order Barang.
 * Penerimaan lain yang berlaku (bukan draf atau batal) dihitung; $receiptId dikecualikan saat mengedit.
 * Baris tanpa requestItemId tidak dibatasi (kepemilikan baris dicek assertReceiptMatchesRequest).
 */
function assertReceiptQuantitiesWithinRequest(PDO $pdo, string $requestId, ?string $receiptId, array $lines): void {
    $wanted = [];
    foreach ($lines as $line) {
        $lineId = trim((string)($line['requestItemId'] ?? ''));
        if ($lineId === '') continue;
        $wanted[$lineId] = ($wanted[$lineId] ?? 0) + (int)($line['qty'] ?? 0);
    }
    if (!$wanted) return;
    $orderLines = $pdo->prepare('SELECT id,requested_qty FROM purchase_request_items WHERE request_id=?');
    $orderLines->execute([$requestId]);
    $requested = [];
    foreach ($orderLines->fetchAll() as $row) $requested[(string)$row['id']] = (int)$row['requested_qty'];
    $others = $pdo->prepare("SELECT gri.request_item_id, SUM(gri.qty) AS qty
        FROM goods_receipt_items gri JOIN goods_receipts gr ON gr.id=gri.receipt_id
        WHERE gr.request_id=? AND gr.status NOT IN ('Draft','Batal') AND gri.request_item_id IS NOT NULL AND gr.id<>?
        GROUP BY gri.request_item_id");
    $others->execute([$requestId, (string)$receiptId]);
    $received = [];
    foreach ($others->fetchAll() as $row) $received[(string)$row['request_item_id']] = (int)$row['qty'];
    foreach ($wanted as $lineId => $qty) {
        if (!isset($requested[$lineId])) throw new DomainException('Baris barang bukan milik Order Barang ini', 422);
        $remaining = max(0, $requested[$lineId] - ($received[$lineId] ?? 0));
        if ($qty > $remaining) throw new DomainException('Jumlah diterima melebihi sisa Order Barang (sisa ' . $remaining . ')', 422);
    }
}

/**
 * Hitung ulang jumlah diterima per baris dari penerimaan yang berlaku (bukan draf atau batal),
 * lalu turunkan status: semua terpenuhi -> received, sebagian -> partial, belum -> submitted.
 * Order draf dan batal tidak disentuh.
 */
function syncPurchaseRequestReceipts(PDO $pdo, string $requestId): void {
    $stmt = $pdo->prepare('SELECT status FROM purchase_requests WHERE id=? LIMIT 1');
    $stmt->execute([$requestId]);
    $status = $stmt->fetchColumn();
    if ($status === false || in_array((string)$status, ['draft', 'cancelled'], true)) return;
    $totals = $pdo->prepare("SELECT gri.request_item_id, SUM(gri.qty) AS qty
        FROM goods_receipt_items gri JOIN goods_receipts gr ON gr.id=gri.receipt_id
        WHERE gr.request_id=? AND gr.status NOT IN ('Draft','Batal') AND gri.request_item_id IS NOT NULL
        GROUP BY gri.request_item_id");
    $totals->execute([$requestId]);
    $received = [];
    foreach ($totals->fetchAll() as $row) $received[(string)$row['request_item_id']] = max(0, (int)$row['qty']);
    $lines = $pdo->prepare('SELECT id,requested_qty FROM purchase_request_items WHERE request_id=?');
    $lines->execute([$requestId]);
    $update = $pdo->prepare('UPDATE purchase_request_items SET received_qty=? WHERE id=?');
    $any = false;
    $all = true;
    $count = 0;
    foreach ($lines->fetchAll() as $line) {
        $count++;
        $qty = $received[(string)$line['id']] ?? 0;
        $update->execute([$qty, $line['id']]);
        if ($qty > 0) $any = true;
        if ($qty < (int)$line['requested_qty']) $all = false;
    }
    if ($count > 0 && $all) {
        $pdo->prepare("UPDATE purchase_requests SET status='received', closed_at=COALESCE(closed_at,CURRENT_TIMESTAMP) WHERE id=?")->execute([$requestId]);
        return;
    }
    // Order yang sudah ditutup tetap ditutup; hanya jumlah diterimanya yang ikut diperbarui.
    if ((string)$status === 'closed') return;
    $next = $any ? 'partial' : ((string)$status === 'ordered' ? 'ordered' : 'submitted');
    $pdo->prepare('UPDATE purchase_requests SET status=?, closed_at=NULL WHERE id=?')->execute([$next, $requestId]);
}

/**
 * Tutup Order Barang yang baru diterima sebagian karena sisa barang tidak tersedia.
 * Keterangan wajib (1-255 karakter); sisa qty tidak lagi dihitung Sudah Dipesan.
 */
function closePurchaseRequest(PDO $pdo, string $requestId, string $note): void {
    $note = trim($note);
    if ($note === '') throw new InvalidArgumentException('Isi keterangan barang yang kurang sebelum menutup order');
    if (mb_strlen($note) > 255) throw new InvalidArgumentException('Keterangan tutup maksimal 255 karakter');
    $stmt = $pdo->prepare('SELECT status FROM purchase_requests WHERE id=? LIMIT 1');
    $stmt->execute([$requestId]);
    $status = $stmt->fetchColumn();
    if ($status === false) throw new DomainException('Order Barang tidak ditemukan', 404);
    if (!purchaseRequestTransitionAllowed((string)$status, 'closed')) {
        throw new DomainException('Hanya Order Barang yang diterima sebagian yang dapat ditutup', 409);
    }
    $pdo->prepare("UPDATE purchase_requests SET status='closed', closed_at=?, close_note=? WHERE id=?")
        ->execute([date('Y-m-d H:i:s'), $note, $requestId]);
}

/** Order Barang yang sudah punya penerimaan berlaku tidak bisa dibatalkan. */
function assertPurchaseRequestCancellable(PDO $pdo, string $requestId): void {
    $stmt = $pdo->prepare("SELECT 1 FROM goods_receipts gr WHERE gr.request_id=? AND gr.status NOT IN ('Draft','Batal') LIMIT 1");
    $stmt->execute([$requestId]);
    if ($stmt->fetchColumn()) throw new DomainException('Order Barang sudah ada penerimaan barang; tidak bisa dibatalkan', 409);
}
