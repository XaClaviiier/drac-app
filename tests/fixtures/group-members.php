<?php
// SQLite check: anggota grup akses, pengguna cabang, dan nama gudang cabang baru.
require __DIR__ . '/../../api/helpers.php';

$pdo = new PDO('sqlite::memory:');
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
$pdo->exec('CREATE TABLE users(id TEXT, is_owner INTEGER, role_id TEXT, branch_id TEXT)');
$pdo->exec("INSERT INTO users VALUES('OWN',1,'1','A'),('HOME',0,'3','B'),('IN',0,'3','A'),('OUT',0,'4','A')");
$pdo->exec('CREATE TABLE user_branch_access(user_id TEXT, branch_id TEXT)');
$pdo->exec("INSERT INTO user_branch_access VALUES('OWN','B'),('HOME','B'),('IN','A'),('IN','B'),('OUT','A')");
$pdo->exec('CREATE TABLE warehouses(id TEXT, code TEXT, name TEXT, address TEXT, branch_id TEXT, is_default INT, is_sellable INT, is_system INT, is_active INT)');
$pdo->exec('CREATE TABLE branch_account_settings(branch_id TEXT, cash_account_id TEXT, bank_account_id TEXT, deposit_destination_account_id TEXT, receivable_coa_id TEXT, service_revenue_coa_id TEXT, goods_revenue_coa_id TEXT, inventory_coa_id TEXT, inventory_usage_coa_id TEXT, cogs_coa_id TEXT, stock_variance_coa_id TEXT, inventory_adjustment_coa_id TEXT, salary_expense_coa_id TEXT, operating_expense_coa_id TEXT)');

setBranchUsers($pdo, 'B', ['OUT']);
assignRoleUsers($pdo, '7', ['OUT', 'OWN']);
assignRoleUsers($pdo, '8', []);
provisionBranch($pdo, ['id' => 'N', 'code' => 'NEW', 'name' => 'CABANG GOWA'], [], static function (): void {});

echo json_encode([
    'access' => $pdo->query("SELECT user_id FROM user_branch_access WHERE branch_id='B' ORDER BY user_id")->fetchAll(PDO::FETCH_COLUMN),
    'otherBranch' => $pdo->query("SELECT COUNT(*) FROM user_branch_access WHERE branch_id='A'")->fetchColumn(),
    'roles' => $pdo->query('SELECT id,role_id FROM users ORDER BY id')->fetchAll(PDO::FETCH_KEY_PAIR),
    'warehouseName' => $pdo->query('SELECT name FROM warehouses')->fetchColumn(),
    'main' => [isMainBranch('BR-001'), isMainBranch('N')],
]);
