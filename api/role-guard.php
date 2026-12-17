<?php
/**
 * Aturan murni untuk perubahan role. Memakai permissionsFromRoleRecord() dari
 * helpers.php supaya hak turunan (mis. Teknisi) ikut dihitung.
 */

function roleIsAdministrator(array $role): bool {
    return strtoupper(trim((string)($role['code'] ?? ''))) === 'ADM'
        || strtolower(trim((string)($role['name'] ?? ''))) === 'administrator';
}

/**
 * Alasan penolakan, atau null bila boleh. $old null = role baru, $new null = hapus.
 * Selain Owner: tidak boleh menyentuh role sendiri maupun Administrator, dan
 * hanya boleh menambah atau mencabut hak yang ia miliki sendiri.
 */
function roleChangeError(bool $isOwner, array $actorPermissions, string $actorRoleId, ?string $targetRoleId, ?array $old, ?array $new): ?string {
    if ($isOwner) return null;
    if ($targetRoleId !== null && $targetRoleId === $actorRoleId) return 'Role milik sendiri hanya dapat diubah oleh Owner';
    if (($old && roleIsAdministrator($old)) || ($new && roleIsAdministrator($new))) return 'Role Administrator hanya dapat diubah oleh Owner';

    $effective = static function (?array $role): array {
        if (!$role) return [];
        if (is_array($role['permissions'] ?? null)) $role['permissions'] = json_encode($role['permissions']);
        return permissionsFromRoleRecord($role);
    };
    $before = $effective($old);
    $after = $effective($new);
    $changed = array_merge(array_diff($after, $before), array_diff($before, $after));
    $unheld = array_values(array_diff($changed, $actorPermissions));
    return $unheld ? 'Anda tidak dapat mengubah hak yang tidak Anda miliki: ' . implode(', ', $unheld) : null;
}

/** Masukkan pengguna ke grup akses. Satu pengguna satu grup; Owner tidak memakai grup. */
function assignRoleUsers(PDO $pdo, string $roleId, array $userIds): void {
    $move = $pdo->prepare('UPDATE users SET role_id = ? WHERE id = ? AND is_owner = 0');
    foreach (array_unique(array_map('strval', $userIds)) as $userId) $move->execute([$roleId, $userId]);
}

/**
 * Pewarisan awal hak pembayaran dari hak faktur, untuk instalasi yang belum
 * mengenal hak pembayaran. Mengembalikan [roleId => permissions] yang berubah.
 */
function inheritedPaymentPermissions(array $roleRows): array {
    $decoded = [];
    foreach ($roleRows as $row) {
        $permissions = json_decode((string)($row['permissions'] ?? '[]'), true);
        $decoded[] = [$row, is_array($permissions) ? $permissions : []];
    }
    // Sudah pernah dipisah: hak yang kosong berarti sengaja dicabut.
    foreach ($decoded as [, $permissions]) {
        foreach ($permissions as $permission) if (str_starts_with((string)$permission, 'payment:')) return [];
    }
    $updates = [];
    foreach ($decoded as [$row, $permissions]) {
        $next = $permissions;
        if (in_array('invoice:view', $permissions, true)) $next[] = 'payment:view';
        if (in_array('invoice:create', $permissions, true) || in_array('invoice:edit', $permissions, true)) $next[] = 'payment:create';
        if (in_array('invoice:delete', $permissions, true) || in_array('invoice:edit', $permissions, true)) $next[] = 'payment:delete';
        if (roleIsAdministrator($row) || str_contains(strtolower((string)($row['name'] ?? '')), 'administrator')) $next[] = 'payment:edit';
        $next = array_values(array_unique($next));
        if ($next !== $permissions) $updates[$row['id']] = $next;
    }
    return $updates;
}
