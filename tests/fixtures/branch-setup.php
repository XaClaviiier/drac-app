<?php
// Pure PHP + in-memory SQLite check for api/branch-setup.php.
require __DIR__ . '/../../api/branch-setup.php';

$pdo = new PDO('sqlite::memory:');
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
$pdo->exec('CREATE TABLE users(id TEXT, is_owner INTEGER)');
$pdo->exec("INSERT INTO users VALUES('OWN',1),('STAFF',0)");
$pdo->exec('CREATE TABLE user_branch_access(user_id TEXT, branch_id TEXT)');
$pdo->exec('CREATE TABLE warehouses(id TEXT PRIMARY KEY, code TEXT UNIQUE, name TEXT, address TEXT, branch_id TEXT, is_default INT, is_sellable INT, is_system INT, is_active INT)');
$pdo->exec('CREATE TABLE cash_accounts(id TEXT PRIMARY KEY, code TEXT UNIQUE, name TEXT, account_type TEXT, branch_id TEXT, ledger_account_id TEXT, is_active INT)');
$pdo->exec('CREATE TABLE branch_account_settings(branch_id TEXT PRIMARY KEY, cash_account_id TEXT, bank_account_id TEXT, deposit_destination_account_id TEXT, receivable_coa_id TEXT, service_revenue_coa_id TEXT, goods_revenue_coa_id TEXT, inventory_coa_id TEXT, inventory_usage_coa_id TEXT, cogs_coa_id TEXT, stock_variance_coa_id TEXT, inventory_adjustment_coa_id TEXT, salary_expense_coa_id TEXT, operating_expense_coa_id TEXT)');
$pdo->exec("INSERT INTO branch_account_settings(branch_id,cash_account_id,bank_account_id,deposit_destination_account_id,receivable_coa_id,service_revenue_coa_id,goods_revenue_coa_id,inventory_coa_id,inventory_usage_coa_id,cogs_coa_id,stock_variance_coa_id,salary_expense_coa_id) VALUES('BR-001','C1','B1','B1','AR','REV-J','REV-B','INV','USE','COGS','VAR','SAL')");
$pdo->exec('CREATE TABLE app_settings(id INT PRIMARY KEY, settings_json TEXT)');

$rejects = static function (string $branchId, string $code, array $codes): bool {
    try { normalizeBranchDocumentCode($codes, $branchId, $code); return false; } catch (InvalidArgumentException) { return true; }
};
$codes = ['BR-001' => 'D', 'BR-002' => 'C', 'BR-003' => 'M'];
$validated = [];
$validate = static function (string $ledger) use (&$validated): void { $validated[] = $ledger; };

provisionBranch($pdo, ['id' => '1700000000000', 'code' => 'CBG-004', 'name' => 'CABANG GOWA', 'address' => 'Jl. A'], ['cash' => 'COA-KAS', 'bank' => ''], $validate);
saveBranchDocumentCode($pdo, '1700000000000', 'G');
$stored = json_decode((string)$pdo->query('SELECT settings_json FROM app_settings WHERE id=1')->fetchColumn(), true);

// Data lama yang sudah bentrok tidak boleh menggagalkan simpan bila kodenya tidak diubah.
$pdo->exec("UPDATE app_settings SET settings_json = '" . json_encode(['branchDocumentCodes' => ['A' => 'D', 'B' => 'D']]) . "' WHERE id = 1");
try { saveBranchDocumentCode($pdo, 'B', 'd'); $unchanged = 'saved'; } catch (InvalidArgumentException) { $unchanged = 'rejected'; }

$out = [
    'unchanged' => $unchanged,
    'normalized' => normalizeBranchDocumentCode($codes, 'BR-009', ' g '),
    'rejected' => [$rejects('BR-009', '', $codes), $rejects('BR-009', 'GG', $codes), $rejects('BR-009', 'D', $codes), $rejects('BR-009', 'X', $codes), $rejects('BR-009', 'P', $codes)],
    'keepOwn' => normalizeBranchDocumentCode($codes, 'BR-002', 'C'),
    'warehouse' => $pdo->query('SELECT id,code,branch_id,is_default,is_active FROM warehouses')->fetchAll(),
    'cash' => $pdo->query('SELECT code,account_type,ledger_account_id FROM cash_accounts')->fetchAll(),
    'mapping' => $pdo->query("SELECT cash_account_id,bank_account_id,receivable_coa_id,inventory_usage_coa_id FROM branch_account_settings WHERE branch_id='1700000000000'")->fetch(),
    'access' => $pdo->query('SELECT user_id FROM user_branch_access')->fetchAll(PDO::FETCH_COLUMN),
    'validated' => $validated,
    'codes' => $stored['branchDocumentCodes'],
    'hasCompany' => isset($stored['company']['name']),
    'letters' => [goodsReceiptBranchLetter('BR-001', $stored['branchDocumentCodes']), goodsReceiptBranchLetter('1700000000000', $stored['branchDocumentCodes']), goodsReceiptBranchLetter('zz', [])],
];

// Cabang kedua memilih akun sendiri; sisanya mengikuti default global lalu cabang utama.
$pdo->exec("UPDATE app_settings SET settings_json = '" . json_encode(['defaultAccounts' => ['cogsCoaId' => 'COGS-GLOBAL']]) . "' WHERE id = 1");
$checkedCoa = [];
provisionBranch($pdo, ['id' => 'B2', 'code' => 'CBG-005', 'name' => 'CABANG B', 'address' => ''], ['cash' => '', 'bank' => ''], $validate,
    ['inventoryUsageCoaId' => 'USE-B2', 'salaryExpenseCoaId' => 'SAL-B2'],
    static function (string $key, string $id) use (&$checkedCoa): void { $checkedCoa[] = "$key=$id"; });
$out['second'] = $pdo->query("SELECT inventory_usage_coa_id,cogs_coa_id,stock_variance_coa_id,salary_expense_coa_id,operating_expense_coa_id,receivable_coa_id FROM branch_account_settings WHERE branch_id='B2'")->fetch();
$out['checkedCoa'] = $checkedCoa;
echo json_encode($out);
