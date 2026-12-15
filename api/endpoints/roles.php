<?php
$actor = $requestUser ?? requireAuthenticatedUser($pdo);

// Semua perubahan role melewati satu pintu: kunci, periksa penjaga, lalu tulis.
$writeRole = static function (string $permission, ?string $targetId, ?array $input, callable $write) use ($pdo, $actor): void {
    $pdo->beginTransaction();
    try {
        lockInventoryMutation($pdo);
        $authorization = lockInventoryMutationAuthorization($pdo, $actor, $permission);
        $old = null;
        if ($targetId !== null) {
            $current = $pdo->prepare('SELECT code,name,permissions FROM roles WHERE id=? FOR UPDATE');
            $current->execute([$targetId]);
            $old = $current->fetch() ?: null;
            if (!$old) throw new DomainException('Role tidak ditemukan', 404);
        }
        $denied = roleChangeError(!empty($authorization['actor']['is_owner']), $authorization['permissions'], (string)($authorization['actor']['role_id'] ?? ''), $targetId, $old, $input);
        if ($denied !== null) throw new DomainException($denied, 403);
        $write($authorization);
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        respondError($error->getMessage(), transactionExceptionStatus($error, 422));
    }
};
// Daftar Pengguna pada grup: memindahkan akun hanya boleh dilakukan Owner.
$addMembers = static function (array $authorization, string $roleId, array $d) use ($pdo): void {
    if (empty($d['userIds'])) return;
    if (empty($authorization['actor']['is_owner'])) throw new DomainException('Hanya Owner yang dapat memindahkan pengguna ke grup akses', 403);
    assignRoleUsers($pdo, $roleId, (array)$d['userIds']);
};
$roleInput = static function (array $d): array {
    return ['code' => (string)($d['code'] ?? ''), 'name' => (string)($d['name'] ?? ''), 'permissions' => array_values((array)($d['permissions'] ?? []))];
};

switch ($method) {
    case 'GET':
        $rows = $pdo->query("SELECT * FROM roles ORDER BY code")->fetchAll();
        foreach ($rows as &$r) {
            $r['isActive'] = (bool)$r['is_active'];
            $r['permissions'] = $r['permissions'] ? json_decode($r['permissions']) : [];
        }
        respondSuccess($rows);
        break;

    case 'POST':
        $d = getInput();
        $input = $roleInput($d);
        $roleId = (string)($d['id'] ?? generateId());
        $writeRole('role:create', null, $input, static function (array $authorization) use ($pdo, $d, $input, $roleId, $addMembers): void {
            $pdo->prepare("INSERT INTO roles (id, code, name, description, permissions, is_active) VALUES (?, ?, ?, ?, ?, ?)")
                ->execute([$roleId, $input['code'], $input['name'], $d['description'] ?? '', json_encode($input['permissions']), !empty($d['isActive'] ?? 1) ? 1 : 0]);
            $addMembers($authorization, $roleId, $d);
        });
        respondSuccess(null, 'Role ditambahkan');
        break;

    case 'PUT':
        if (!$id) respondError('ID required');
        $d = getInput();
        $input = $roleInput($d);
        $writeRole('role:edit', (string)$id, $input, static function (array $authorization) use ($pdo, $d, $input, $id, $addMembers): void {
            $pdo->prepare("UPDATE roles SET code=?, name=?, description=?, permissions=?, is_active=? WHERE id=?")
                ->execute([$input['code'], $input['name'], $d['description'] ?? '', json_encode($input['permissions']), !empty($d['isActive'] ?? 1) ? 1 : 0, $id]);
            $addMembers($authorization, (string)$id, $d);
        });
        respondSuccess(null, 'Role diupdate');
        break;

    case 'DELETE':
        if (!$id) respondError('ID required');
        $writeRole('role:delete', (string)$id, null, static function () use ($pdo, $id): void {
            $used = $pdo->prepare('SELECT COUNT(*) FROM users WHERE role_id=?');
            $used->execute([$id]);
            $count = (int)$used->fetchColumn();
            if ($count > 0) throw new DomainException("Role masih dipakai {$count} pengguna. Pindahkan pengguna ke role lain dulu.", 409);
            $pdo->prepare("DELETE FROM roles WHERE id=?")->execute([$id]);
        });
        respondSuccess(null, 'Role dihapus');
        break;

    default: respondError('Method not allowed', 405);
}
