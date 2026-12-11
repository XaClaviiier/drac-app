<?php
// Permintaan Barang per cabang. Izin dasar (request:view/create/edit/delete) dicek di index.php;
// request:order untuk status "dipesan" dan "diterima" dicek di sini.
require_once __DIR__ . '/../purchase-request.php';
ensurePurchaseRequestSchema($pdo);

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
                if (!$rows) respondError('Purchase Order tidak ditemukan', 404);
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
                if (purchaseRequestStatusNeedsOrderPermission($newStatus) && !authenticatedUserHasPermission($pdo, $actor, 'request:order')) {
                    respondError('Akun tidak memiliki izin memesan atau menandai Purchase Order diterima', 403);
                }
                $pdo->beginTransaction();
                $request = $findRequest($pdo, (string)$id, $accessibleBranchIds, true);
                if (!$request) throw new DomainException('Purchase Order tidak ditemukan', 404);
                if (!purchaseRequestTransitionAllowed((string)$request['status'], $newStatus)) {
                    throw new DomainException('Status tidak dapat diubah dari ' . $request['status'] . ' ke ' . $newStatus, 409);
                }
                $now = date('Y-m-d H:i:s');
                if ($newStatus === 'ordered') {
                    $pdo->prepare('UPDATE purchase_requests SET status=?, ordered_by=?, ordered_at=? WHERE id=?')->execute([$newStatus, $actor['id'] ?? null, $now, $id]);
                } elseif ($newStatus === 'received' || $newStatus === 'cancelled') {
                    $pdo->prepare('UPDATE purchase_requests SET status=?, closed_at=? WHERE id=?')->execute([$newStatus, $now, $id]);
                    if ($newStatus === 'received') $pdo->prepare('UPDATE purchase_request_items SET received_qty=requested_qty WHERE request_id=?')->execute([$id]);
                } else {
                    $pdo->prepare('UPDATE purchase_requests SET status=? WHERE id=?')->execute([$newStatus, $id]);
                }
                $pdo->commit();
                respondSuccess(['id' => (string)$id, 'status' => $newStatus], 'Status permintaan diperbarui');
            }
            if ($id) respondError('Endpoint tidak tersedia', 404);

            $initialStatus = purchaseRequestInitialStatus($input['status'] ?? '');
            if ($initialStatus === 'ordered' && !authenticatedUserHasPermission($pdo, $actor, 'request:order')) {
                respondError('Akun tidak memiliki izin memesan atau menandai Purchase Order diterima', 403);
            }
            $branchId = trim((string)($input['branchId'] ?? ''));
            assertAccessibleBranch($pdo, $actor, $branchId);
            assertActiveBranch($pdo, $branchId);
            $requesterId = purchaseRequestRequesterId($pdo, $input['requestedById'] ?? '', (string)($actor['id'] ?? ''), $branchId);
            $pdo->beginTransaction();
            $items = parsePurchaseRequestItems($pdo, $input['items'] ?? null);
            $supplierId = $cleanSupplier($pdo, $input['supplierId'] ?? '');
            $notes = $cleanNotes($input['notes'] ?? '');
            $branch = $pdo->prepare('SELECT code FROM branches WHERE id=? LIMIT 1');
            $branch->execute([$branchId]);
            $requestId = generateId();
            $number = nextPurchaseRequestNumber($pdo, $branchId, (string)$branch->fetchColumn(), date('Ym'));
            insertPurchaseRequest($pdo, ['id' => $requestId, 'requestNumber' => $number, 'branchId' => $branchId, 'supplierId' => $supplierId,
                'notes' => $notes, 'requestedBy' => $requesterId, 'status' => $initialStatus], $items);
            $pdo->commit();
            $createdMessage = ['draft' => 'Purchase Order disimpan sebagai Draf', 'submitted' => 'Purchase Order diajukan', 'ordered' => 'Purchase Order dipesan'][$initialStatus];
            respondSuccess(['id' => $requestId, 'requestNumber' => $number, 'status' => $initialStatus], $createdMessage);

        case 'PUT':
            if (!$id) respondError('ID permintaan wajib diisi', 422);
            $input = getInput();
            $pdo->beginTransaction();
            $request = $findRequest($pdo, (string)$id, $accessibleBranchIds, true);
            if (!$request) throw new DomainException('Purchase Order tidak ditemukan', 404);
            if ($request['status'] !== 'draft') throw new DomainException('Purchase Order hanya dapat diubah saat masih draf', 409);
            $supplierId = array_key_exists('supplierId', $input) ? $cleanSupplier($pdo, $input['supplierId']) : $request['supplier_id'];
            $notes = array_key_exists('notes', $input) ? $cleanNotes($input['notes']) : (string)$request['notes'];
            if (array_key_exists('items', $input)) replacePurchaseRequestItems($pdo, (string)$id, parsePurchaseRequestItems($pdo, $input['items']));
            $pdo->prepare('UPDATE purchase_requests SET supplier_id=?, notes=? WHERE id=?')->execute([$supplierId, $notes, $id]);
            $pdo->commit();
            respondSuccess(['id' => (string)$id], 'Purchase Order diperbarui');

        case 'DELETE':
            if (!$id) respondError('ID permintaan wajib diisi', 422);
            $pdo->beginTransaction();
            $request = $findRequest($pdo, (string)$id, $accessibleBranchIds, true);
            if (!$request) throw new DomainException('Purchase Order tidak ditemukan', 404);
            if ($request['status'] !== 'draft') throw new DomainException('Hanya permintaan draft yang dapat dihapus. Batalkan permintaan yang sudah diajukan.', 409);
            $pdo->prepare('DELETE FROM purchase_request_items WHERE request_id=?')->execute([$id]);
            $pdo->prepare('DELETE FROM purchase_requests WHERE id=?')->execute([$id]);
            $pdo->commit();
            respondSuccess(null, 'Purchase Order dihapus');

        default:
            respondError('Method not allowed', 405);
    }
} catch (InvalidArgumentException | DomainException $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    respondError($error->getMessage(), transactionExceptionStatus($error, 422));
} catch (Throwable $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('purchase-requests failed: ' . $error->getMessage());
    respondError('Purchase Order gagal diproses', 500);
}
