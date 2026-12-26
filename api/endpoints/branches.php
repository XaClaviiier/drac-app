<?php
// BRANCHES CRUD
$actor = $requestUser ?? requireAuthenticatedUser($pdo);
switch ($method) {
    case 'GET':
        $rows = $pdo->query("SELECT * FROM branches ORDER BY code")->fetchAll();
        foreach ($rows as &$r) { $r['isActive'] = (bool)$r['is_active']; $r['reviewUrl'] = $r['review_url'] ?? ''; $r['personInCharge'] = $r['person_in_charge'] ?? ''; }
        respondSuccess($rows);
        break;

    case 'POST':
        $d = getInput();
        $branchId = (string)($d['id'] ?? generateId());
        $pdo->beginTransaction();
        try {
            lockInventoryMutation($pdo);
            $authorization=lockInventoryMutationAuthorization($pdo,$actor,'branch:create');
            $actor=$authorization['actor'];
            $stmt = $pdo->prepare("INSERT INTO branches (id, code, name, address, phone, person_in_charge, review_url, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
            $stmt->execute([$branchId,$d['code'],$d['name'],$d['address'] ?? '',$d['phone'] ?? '',$d['personInCharge'] ?? '',$d['reviewUrl'] ?? '',!empty($d['isActive'] ?? 1) ? 1 : 0]);
            saveBranchDocumentCode($pdo, $branchId, (string)($d['documentCode'] ?? ''));
            provisionBranch($pdo, ['id'=>$branchId,'code'=>$d['code'],'name'=>$d['name'],'address'=>$d['address'] ?? ''],
                ['cash'=>(string)($d['cashLedgerAccountId'] ?? ''),'bank'=>(string)($d['bankLedgerAccountId'] ?? '')],
                static fn(string $ledger) => validateCashLedgerMapping($pdo, $ledger),
                is_array($d['accountMapping'] ?? null) ? $d['accountMapping'] : [],
                static fn(string $key, string $accountId) => assertBranchCoaAccount($pdo, $key, $accountId));
            $pdo->commit();respondSuccess(null, 'Cabang ditambahkan');
        } catch(Throwable $error) {if($pdo->inTransaction())$pdo->rollBack();respondError($error->getMessage(),transactionExceptionStatus($error,422));}
        break;

    case 'PUT':
        if (!$id) respondError('ID required');
        $d = getInput();
        $pdo->beginTransaction();
        try {
            lockInventoryMutation($pdo);
            $authorization=lockInventoryMutationAuthorization($pdo,$actor,'branch:edit');
            $actor=$authorization['actor'];
            assertLockedInventoryBranchAccess($authorization,$id);
            $current=$pdo->prepare("SELECT id,is_active FROM branches WHERE id=? FOR UPDATE");$current->execute([$id]);if(!$current->fetch())throw new DomainException('Cabang tidak ditemukan',404);
            if (isMainBranch((string)$id) && empty($d['isActive'] ?? 1)) throw new DomainException('Cabang utama tidak dapat dinonaktifkan', 409);
            $stmt = $pdo->prepare("UPDATE branches SET code=?, name=?, address=?, phone=?, person_in_charge=?, review_url=?, is_active=? WHERE id=?");
            $stmt->execute([$d['code'], $d['name'], $d['address'] ?? '', $d['phone'] ?? '', $d['personInCharge'] ?? '', $d['reviewUrl'] ?? '', !empty($d['isActive'] ?? 1) ? 1 : 0, $id]);
            if (array_key_exists('userIds', $d)) {
                if (empty($authorization['actor']['is_owner'])) throw new DomainException('Hanya Owner yang dapat mengatur pengguna cabang', 403);
                setBranchUsers($pdo, (string)$id, (array)$d['userIds']);
            }
            if (isset($d['documentCode'])) saveBranchDocumentCode($pdo, (string)$id, (string)$d['documentCode']);
            $pdo->commit();respondSuccess(null, 'Cabang diupdate');
        } catch(Throwable $error) {if($pdo->inTransaction())$pdo->rollBack();respondError($error->getMessage(),transactionExceptionStatus($error,422));}
        break;

    case 'DELETE':
        if (!$id) respondError('ID required');
        $pdo->beginTransaction();
        try {
            lockInventoryMutation($pdo);
            $authorization=lockInventoryMutationAuthorization($pdo,$actor,'branch:delete');
            $actor=$authorization['actor'];
            assertLockedInventoryBranchAccess($authorization,$id);
            $current=$pdo->prepare("SELECT id,is_active FROM branches WHERE id=? FOR UPDATE");$current->execute([$id]);if(!$current->fetch())throw new DomainException('Cabang tidak ditemukan',404);
            if (isMainBranch((string)$id)) throw new DomainException('Cabang utama tidak dapat dinonaktifkan', 409);
            $pdo->prepare("UPDATE branches SET is_active=0 WHERE id=?")->execute([$id]);
            $pdo->commit();respondSuccess(null, 'Cabang dinonaktifkan');
        } catch(Throwable $error) {if($pdo->inTransaction())$pdo->rollBack();respondError($error->getMessage(),transactionExceptionStatus($error,422));}
        break;

    default: respondError('Method not allowed', 405);
}
