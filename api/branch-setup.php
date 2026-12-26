<?php
/**
 * Kelengkapan cabang: kode dokumen, gudang utama, kas/bank, dan pemetaan akun.
 * SQL sengaja portabel supaya bisa diuji tanpa MySQL; transaksi dan kunci
 * menjadi tanggung jawab pemanggil.
 */

const BRANCH_LEGACY_RECEIPT_LETTERS = ['BR-001' => 'P', 'BR-002' => 'C', 'BR-003' => 'M'];

/**
 * Akun jurnal yang berbeda per cabang. Dipakai bersama oleh skema, endpoint
 * pemetaan, pembuatan cabang, dan pembacaan default.
 * Kunci = nama di API; nilai = kolom, label, dan jenis akun perkiraan yang boleh dipilih.
 */
const BRANCH_COA_FIELDS = [
    'inventoryUsageCoaId' => ['column' => 'inventory_usage_coa_id', 'label' => 'Biaya pemakaian barang', 'types' => ['Expense']],
    'cogsCoaId' => ['column' => 'cogs_coa_id', 'label' => 'Beban pokok penjualan', 'types' => ['Expense']],
    'stockVarianceCoaId' => ['column' => 'stock_variance_coa_id', 'label' => 'Beban selisih stok opname', 'types' => ['Expense']],
    'inventoryAdjustmentCoaId' => ['column' => 'inventory_adjustment_coa_id', 'label' => 'Akun penyesuaian persediaan', 'types' => ['Equity', 'Expense']],
    'salaryExpenseCoaId' => ['column' => 'salary_expense_coa_id', 'label' => 'Beban gaji', 'types' => ['Expense']],
    'operatingExpenseCoaId' => ['column' => 'operating_expense_coa_id', 'label' => 'Beban operasional', 'types' => ['Expense']],
];

/** Akun bersama semua cabang. Hanya disalin sebagai cadangan; default global tetap menang. */
const BRANCH_SHARED_COA_FIELDS = [
    'receivableCoaId' => 'receivable_coa_id',
    'serviceRevenueCoaId' => 'service_revenue_coa_id',
    'goodsRevenueCoaId' => 'goods_revenue_coa_id',
    'inventoryCoaId' => 'inventory_coa_id',
];

function isMainBranch(string $branchId): bool {
    return $branchId === 'BR-001';
}

function ensureBranchPersonSchema(PDO $pdo): void {
    // Instalasi dari skema dasar belum punya tabel pengaturan, sedangkan cabang
    // baru menyimpan kode dokumennya di sana. DDL harus di luar transaksi simpan.
    $pdo->exec('CREATE TABLE IF NOT EXISTS app_settings (id TINYINT UNSIGNED NOT NULL DEFAULT 1, settings_json JSON NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, PRIMARY KEY (id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
    if (!$pdo->query("SHOW TABLES LIKE 'branches'")->fetchColumn()) return;
    ensureTableColumn($pdo, 'branches', 'person_in_charge', 'VARCHAR(120) NULL AFTER phone');
}

/** Atur siapa yang boleh mengakses cabang. Owner dan cabang utama pengguna tidak pernah dicabut. */
function setBranchUsers(PDO $pdo, string $branchId, array $userIds): void {
    $wanted = array_fill_keys(array_map('strval', $userIds), true);
    $users = $pdo->query('SELECT id,branch_id FROM users WHERE is_owner = 0')->fetchAll(PDO::FETCH_ASSOC);
    $remove = $pdo->prepare('DELETE FROM user_branch_access WHERE user_id = ? AND branch_id = ?');
    $add = $pdo->prepare('INSERT INTO user_branch_access(user_id,branch_id) VALUES(?,?)');
    foreach ($users as $user) {
        $userId = (string)$user['id'];
        $isHome = (string)$user['branch_id'] === $branchId;
        $remove->execute([$userId, $branchId]);
        if ($isHome || isset($wanted[$userId])) $add->execute([$userId, $branchId]);
    }
}

/** Satu huruf A-Z yang belum dipakai cabang lain di dokumen maupun penerimaan. */
function normalizeBranchDocumentCode(array $branchCodes, string $branchId, string $code): string {
    $code = strtoupper(trim($code));
    if (!preg_match('/^[A-WYZ]$/', $code)) throw new InvalidArgumentException('Kode dokumen cabang harus satu huruf A-Z selain X.');
    foreach ([$branchCodes, BRANCH_LEGACY_RECEIPT_LETTERS] as $taken) {
        foreach ($taken as $otherId => $otherCode) {
            if ((string)$otherId !== $branchId && strtoupper((string)$otherCode) === $code) {
                throw new InvalidArgumentException("Kode dokumen {$code} sudah dipakai cabang lain.");
            }
        }
    }
    return $code;
}

function goodsReceiptBranchLetter(string $branchId, array $branchCodes): string {
    return BRANCH_LEGACY_RECEIPT_LETTERS[$branchId] ?? (strtoupper(trim((string)($branchCodes[$branchId] ?? ''))) ?: 'X');
}

/** Instalasi tanpa tabel pengaturan tetap bisa menomori dokumen. */
function branchDocumentCodesForNumbering(PDO $pdo): array {
    try {
        $json = $pdo->query('SELECT settings_json FROM app_settings WHERE id = 1')->fetchColumn();
    } catch (PDOException) {
        return [];
    }
    return json_decode((string)$json, true)['branchDocumentCodes'] ?? [];
}

function branchStoredSettings(PDO $pdo): array {
    $lock = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' FOR UPDATE' : '';
    $json = $pdo->query('SELECT settings_json FROM app_settings WHERE id = 1' . $lock)->fetchColumn();
    $stored = $json === false ? null : json_decode((string)$json, true);
    return is_array($stored) ? $stored : [];
}

function saveBranchDocumentCode(PDO $pdo, string $branchId, string $code): void {
    $stored = branchStoredSettings($pdo);
    if (strtoupper(trim($code)) !== '' && strtoupper(trim($code)) === ($stored['branchDocumentCodes'][$branchId] ?? null)) return;
    $exists = (int)$pdo->query('SELECT COUNT(*) FROM app_settings WHERE id = 1')->fetchColumn() > 0;
    // Baris baru harus lengkap: klien memakai isi baris ini apa adanya.
    $settings = array_replace(require __DIR__ . '/settings-defaults.php', $stored);
    $settings['branchDocumentCodes'][$branchId] = normalizeBranchDocumentCode($settings['branchDocumentCodes'], $branchId, $code);
    $json = json_encode($settings, JSON_UNESCAPED_UNICODE);
    $sql = $exists ? 'UPDATE app_settings SET settings_json = ? WHERE id = 1' : 'INSERT INTO app_settings (id, settings_json) VALUES (1, ?)';
    $pdo->prepare($sql)->execute([$json]);
}

/** Akun cabang harus akun detail aktif dengan jenis yang sesuai fungsinya. */
function assertBranchCoaAccount(PDO $pdo, string $key, string $accountId): void {
    $field = BRANCH_COA_FIELDS[$key] ?? null;
    if (!$field) throw new InvalidArgumentException('Jenis akun cabang tidak dikenal');
    $lock = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' FOR UPDATE' : '';
    $stmt = $pdo->prepare('SELECT a.account_type,a.is_active,EXISTS(SELECT 1 FROM chart_of_accounts c WHERE c.parent_id=a.id) has_children FROM chart_of_accounts a WHERE a.id=?' . $lock);
    $stmt->execute([$accountId]);
    $account = $stmt->fetch();
    if (!$account || !$account['is_active'] || !in_array($account['account_type'], $field['types'], true) || $account['has_children']) {
        $kinds = implode(' atau ', array_map(static fn(string $type): string => $type === 'Expense' ? 'Beban' : ($type === 'Equity' ? 'Ekuitas' : $type), $field['types']));
        throw new InvalidArgumentException($field['label'] . ' harus berupa akun detail ' . $kinds . ' yang aktif');
    }
}

/**
 * Siapkan kelengkapan cabang baru. Kas/bank hanya dibuat bila akun perkiraannya
 * dipilih: akun tanpa perkiraan tidak bisa dipakai membukukan apa pun.
 *
 * @param array{cash?:string,bank?:string} $ledgerIds
 * @param callable(string):void $validateLedger
 * @param array<string,string> $coaIds akun per cabang yang dipilih pengguna, kunci dari BRANCH_COA_FIELDS
 * @param null|callable(string,string):void $validateCoa
 */
function provisionBranch(PDO $pdo, array $branch, array $ledgerIds, callable $validateLedger, array $coaIds = [], ?callable $validateCoa = null): void {
    $branchId = (string)$branch['id'];
    $name = (string)$branch['name'];
    $label = static fn(string $prefix): string => mb_substr($prefix . ' ' . $name, 0, 100);

    $pdo->prepare('INSERT INTO warehouses(id,code,name,address,branch_id,is_default,is_sellable,is_system,is_active) VALUES(?,?,?,?,?,1,1,0,1)')
        ->execute(['WH-' . substr(preg_replace('/[^A-Za-z0-9]/', '', $branchId), -12), 'GD-' . $branch['code'], mb_substr($name, 0, 100), (string)($branch['address'] ?? ''), $branchId]);

    $accounts = ['cash' => null, 'bank' => null];
    foreach (['cash' => ['CASH-', 'KAS-', 'KAS TUNAI'], 'bank' => ['BANK-', 'BANK-', 'BANK / TRANSFER']] as $type => [$idPrefix, $codePrefix, $title]) {
        $ledger = trim((string)($ledgerIds[$type] ?? ''));
        if ($ledger === '') continue;
        $validateLedger($ledger);
        $accounts[$type] = $idPrefix . $branchId;
        $pdo->prepare('INSERT INTO cash_accounts(id,code,name,account_type,branch_id,ledger_account_id,is_active) VALUES(?,?,?,?,?,?,1)')
            ->execute([$accounts[$type], $codePrefix . $branch['code'], $label($title), $type, $branchId, $ledger]);
    }

    // Sumber nilai awal: cabang utama BR-001, bukan baris acak. Urutan teks
    // ID menaruh cabang buatan baru (ID angka) sebelum BR-001.
    $source = $pdo->query("SELECT * FROM branch_account_settings WHERE branch_id='BR-001'")->fetch()
        ?: $pdo->query('SELECT * FROM branch_account_settings ORDER BY branch_id LIMIT 1')->fetch()
        ?: [];
    try {
        $global = branchStoredSettings($pdo)['defaultAccounts'] ?? [];
    } catch (PDOException) {
        $global = []; // instalasi tanpa tabel pengaturan: tidak ada default global
    }
    $values = [];
    foreach (BRANCH_SHARED_COA_FIELDS as $key => $column) {
        $values[$column] = trim((string)($source[$column] ?? '')) ?: (trim((string)($global[$key] ?? '')) ?: null);
    }
    // Akun per cabang: pilihan pengguna, lalu default global, lalu nilai cabang utama.
    foreach (BRANCH_COA_FIELDS as $key => $field) {
        $chosen = trim((string)($coaIds[$key] ?? ''));
        if ($chosen !== '') {
            if ($validateCoa) $validateCoa($key, $chosen);
            $values[$field['column']] = $chosen;
        } else {
            $values[$field['column']] = trim((string)($global[$key] ?? '')) ?: (trim((string)($source[$field['column']] ?? '')) ?: null);
        }
    }
    $columns = array_merge(['branch_id', 'cash_account_id', 'bank_account_id', 'deposit_destination_account_id'], array_keys($values));
    $pdo->prepare('INSERT INTO branch_account_settings(' . implode(',', $columns) . ') VALUES(' . implode(',', array_fill(0, count($columns), '?')) . ')')
        ->execute([$branchId, $accounts['cash'], $accounts['bank'], $accounts['bank'], ...array_values($values)]);

    $pdo->prepare('INSERT INTO user_branch_access(user_id,branch_id) SELECT id, ? FROM users WHERE is_owner = 1')->execute([$branchId]);
}
