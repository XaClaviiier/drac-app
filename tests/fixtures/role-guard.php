<?php
// Pure PHP checks for api/role-guard.php. No database needed.
require __DIR__ . '/../../api/helpers.php';
require_once __DIR__ . '/../../api/role-guard.php';

$role = fn(string $code, string $name, array $permissions) => ['code' => $code, 'name' => $name, 'permissions' => $permissions];
$actor = ['role:view', 'role:create', 'role:edit', 'invoice:view'];
$kasir = $role('KSR', 'Kasir', ['invoice:view', 'payment:view']);
$denied = fn(?string $message) => $message !== null;

echo json_encode([
    'ownerAnything' => roleChangeError(true, [], '1', '1', null, $role('ADM', 'Administrator', ['all_branches'])),
    'ownRole' => $denied(roleChangeError(false, $actor, '5', '5', $kasir, $role('KSR', 'Kasir', ['invoice:view']))),
    'grantUnheld' => $denied(roleChangeError(false, $actor, '5', '3', $kasir, $role('KSR', 'Kasir', ['invoice:view', 'payment:view', 'all_branches']))),
    'revokeUnheld' => $denied(roleChangeError(false, $actor, '5', '3', $kasir, $role('KSR', 'Kasir', ['invoice:view']))),
    'keepUnheld' => roleChangeError(false, $actor, '5', '3', $kasir, $role('KSR', 'Kasir Depan', ['invoice:view', 'payment:view'])),
    'createWithinOwn' => roleChangeError(false, $actor, '5', null, null, $role('X', 'Baru', ['invoice:view'])),
    'renameToAdmin' => $denied(roleChangeError(false, $actor, '5', '3', $kasir, $role('ADM', 'Kasir', ['invoice:view', 'payment:view']))),
    'renameToTechnician' => $denied(roleChangeError(false, $actor, '5', '3', $kasir, $role('TKN', 'Kasir', ['invoice:view', 'payment:view']))),
    'deleteAdmin' => $denied(roleChangeError(false, $actor, '5', '1', $role('ADM', 'Administrator', []), null)),
    'deleteUnheld' => $denied(roleChangeError(false, $actor, '5', '3', $kasir, null)),
    'paymentFresh' => inheritedPaymentPermissions([['id' => '3', 'code' => 'KSR', 'name' => 'Kasir', 'permissions' => '["invoice:view","invoice:create"]'], ['id' => '1', 'code' => 'ADM', 'name' => 'Administrator', 'permissions' => '[]']]),
    'paymentAlreadySplit' => inheritedPaymentPermissions([['id' => '3', 'code' => 'KSR', 'name' => 'Kasir', 'permissions' => '["invoice:view"]'], ['id' => '2', 'code' => 'SPV', 'name' => 'Supervisor', 'permissions' => '["payment:view"]']]),
]);
