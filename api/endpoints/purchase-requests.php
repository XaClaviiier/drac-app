<?php
// Order Barang per cabang. Izin dasar (request:view/create/edit/delete) dicek di index.php.
// Diterima Sebagian/Diterima hanya diturunkan dari Penerimaan Barang, tidak diubah manual.
require_once __DIR__ . '/../purchase-request.php';
ensurePurchaseRequestSchema($pdo);
ensurePurchaseRequestReceiptLinks($pdo);

$actor = $requestUser ?? requireAuthenticatedUser($pdo);
$accessibleBranchIds = array_map('strval', getAccessibleBranchIds($pdo, $actor));

/** Muat permintaan yang boleh dilihat aktor (dikunci bila di dalam transaksi). */
$findRequest = static function (PDO $pdo, string $requestId, array $branchIds, bool $lock = false): ?array {
    if (!$branchIds) return null;
    $marks = implode(',', array_fill(0, count($branchIds), '?'));
    $stmt = $pdo->prepare("SELECT * FROM purchase_requests WHERE id=? AND branch_id IN ($marks)" . ($lock ? ' FOR UPDATE' : ''));
    $stmt->execute(array_merge([$requestId], $branchIds));
    return $stmt->fetch() ?: null;
};
$cleanNotes = static function (mixed $value): string {
    $notes = trim((string)$value);
    if (mb_strlen($notes) > 255) throw new InvalidArgumentException('Catatan maksimal 255 karakter');
    return $notes;
};
$cleanSupplier = static function (PDO $pdo, mixed $value): ?string {
    $supplierId = trim((string)$value);
    if ($supplierId === '') return null;
    $stmt = $pdo->prepare('SELECT id FROM suppliers WHERE id=? LIMIT 1');
    $stmt->execute([$supplierId]);
    if (!$stmt->fetch()) throw new InvalidArgumentException('Supplier tidak ditemukan');
    return $supplierId;
};

try {
    switch ($method) {
        case 'GET':
            if ($id === 'open-quantities') {
                $branchId = trim((string)($_GET['branchId'] ?? 'ALL'));
                if ($branchId !== 'ALL' && !in_array($branchId, $accessibleBranchIds, true)) throw new DomainException('Cabang tidak dapat diakses', 403);
                respondSuccess(openPurchaseRequestQuantities($pdo, $branchId === 'ALL' ? $accessibleBranchIds : [$branchId]));
            }
            if ($id) {
                $rows = fetchPurchaseRequests($pdo, $accessibleBranchIds, [], (string)$id);
                if (!$rows) respondError('Order Barang tidak ditemukan', 404);
                $receipts = $pdo->prepare('SELECT id,receipt_number,date,status FROM goods_receipts WHERE request_id=? ORDER BY date DESC, receipt_number DESC');
                $receipts->execute([(string)$id]);
                $rows[0]['receipts'] = array_map(static fn($r) => ['id' => (string)$r['id'], 'receiptNumber' => $r['receipt_number'], 'date' => $r['date'], 'status' => $r['status']], $receipts->fetchAll());
                respondSuccess($rows[0]);
            }
            respondSuccess(fetchPurchaseRequests($pdo, $accessibleBranchIds, [
                'status' => trim((string)($_GET['status'] ?? '')),
                'branchId' => trim((string)($_GET['branchId'] ?? '')) === 'ALL' ? '' : trim((string)($_GET['branchId'] ?? '')),
            ]));

        case 'POST':
            $input = getInput();
            if ($id && $action === 'status') {
                $newStatus = trim((string)($input['status'] ?? ''));
                if (!in_array($newStatus, ['submitted', 'cancelled', 'closed'], true)) throw new DomainException('Status tidak dapat diubah manual', 422);
                $pdo->beginTransaction();
                $request = $findRequest($pdo, (string)$id, $accessibleBranchIds, true);
                if (!$request) throw new DomainException('Order Barang tidak ditemukan', 404);
                if ($newStatus === 'closed') {
                    closePurchaseRequest($pdo, (string)$id, (string)($input['note'] ?? ''));
                    $pdo->commit();
                    respondSuccess(['id' => (string)$id, 'status' => 'closed'], 'Order Barang ditutup');
                }
                if (!purchaseRequestTransitionAllowed((string)$request['status'], $newStatus)) {
                    throw new DomainException('Status tidak dapat diubah dari ' . $request['status'] . ' ke ' . $newStatus, 409);
                }
                $now = date('Y-m-d H:i:s');
                if ($newStatus === 'cancelled') {
                    assertPurchaseRequestCancellable($pdo, (string)$id);
                    $pdo->prepare('UPDATE purchase_requests SET status=?, closed_at=? WHERE id=?')->execute([$newStatus, $now, $id]);
                } else {
                    $pdo->prepare('UPDATE purchase_requests SET status=? WHERE id=?')->execute([$newStatus, $id]);
                }
                $pdo->commit();
                respondSuccess(['id' => (string)$id, 'status' => $newStatus], $newStatus === 'cancelled' ? 'Order Barang dibatalkan' : 'Order Barang diajukan');
            }
            if ($id) respondError('Endpoint tidak tersedia', 404);

            $initialStatus = purchaseRequestInitialStatus($input['status'] ?? '');
            $branchId = trim((string)($input['branchId'] ?? ''));
            assertAccessibleBranch($pdo, $actor, $branchId);
            assertActiveBranch($pdo, $branchId);
            $requesterId = purchaseRequestRequesterId($pdo, $input['requestedById'] ?? '', (string)($actor['id'] ?? ''), $branchId);
            $pdo->beginTransaction();
            $items = parsePurchaseRequestItems($pdo, $input['items'] ?? null);
            $supplierId = $cleanSupplier($pdo, $input['supplierId'] ?? '');
            $notes = $cleanNotes($input['notes'] ?? '');
            $requestDate = purchaseRequestDate($input['requestedAt'] ?? '', date('Y-m-d'));
            $branch = $pdo->prepare('SELECT code FROM branches WHERE id=? LIMIT 1');
            $branch->execute([$branchId]);
            $requestId = generateId();
            $number = nextPurchaseRequestNumber($pdo, $branchId, (string)$branch->fetchColumn(), str_replace('-', '', substr($requestDate, 0, 7)));
            insertPurchaseRequest($pdo, ['id' => $requestId, 'requestNumber' => $number, 'branchId' => $branchId, 'supplierId' => $supplierId,
                'notes' => $notes, 'requestedBy' => $requesterId, 'status' => $initialStatus, 'requestedAt' => $requestDate . ' ' . date('H:i:s')], $items);
            $pdo->commit();
            $createdMessage = $initialStatus === 'draft' ? 'Order Barang disimpan sebagai Draf' : 'Order Barang diajukan';
            respondSuccess(['id' => $requestId, 'requestNumber' => $number, 'status' => $initialStatus], $createdMessage);

        case 'PUT':
            if (!$id) respondError('ID permintaan wajib diisi', 422);
            $input = getInput();
            $pdo->beginTransaction();
            $request = $findRequest($pdo, (string)$id, $accessibleBranchIds, true);
            if (!$request) throw new DomainException('Order Barang tidak ditemukan', 404);
            if ($request['status'] !== 'draft') throw new DomainException('Order Barang hanya dapat diubah saat masih draf', 409);
            $supplierId = array_key_exists('supplierId', $input) ? $cleanSupplier($pdo, $input['supplierId']) : $request['supplier_id'];
            $notes = array_key_exists('notes', $input) ? $cleanNotes($input['notes']) : (string)$request['notes'];
            $requestedAt = array_key_exists('requestedAt', $input)
                ? purchaseRequestDate($input['requestedAt'], date('Y-m-d')) . substr((string)$request['requested_at'], 10)
                : (string)$request['requested_at'];
            if (array_key_exists('items', $input)) replacePurchaseRequestItems($pdo, (string)$id, parsePurchaseRequestItems($pdo, $input['items']));
            $pdo->prepare('UPDATE purchase_requests SET supplier_id=?, notes=?, requested_at=? WHERE id=?')->execute([$supplierId, $notes, $requestedAt, $id]);
            $pdo->commit();
            respondSuccess(['id' => (string)$id], 'Order Barang diperbarui');

        case 'DELETE':
            if (!$id) respondError('ID permintaan wajib diisi', 422);
            $pdo->beginTransaction();
            $request = $findRequest($pdo, (string)$id, $accessibleBranchIds, true);
            if (!$request) throw new DomainException('Order Barang tidak ditemukan', 404);
            if ($request['status'] !== 'draft') throw new DomainException('Hanya permintaan draft yang dapat dihapus. Batalkan Order Barang yang sudah diajukan.', 409);
            $pdo->prepare('DELETE FROM purchase_request_items WHERE request_id=?')->execute([$id]);
            $pdo->prepare('DELETE FROM purchase_requests WHERE id=?')->execute([$id]);
            $pdo->commit();
            respondSuccess(null, 'Order Barang dihapus');

        default:
            respondError('Method not allowed', 405);
    }
} catch (InvalidArgumentException | DomainException $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    respondError($error->getMessage(), transactionExceptionStatus($error, 422));
} catch (Throwable $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('purchase-requests failed: ' . $error->getMessage());
    respondError('Order Barang gagal diproses', 500);
}
