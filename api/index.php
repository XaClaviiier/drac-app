<?php
// ==========================================================
// DOKTER AC MOBIL - Main API Router
// ==========================================================
date_default_timezone_set('Asia/Makassar');
require_once 'config.php';
require_once 'helpers.php';
require_once 'customer-import.php';
require_once 'item-usage.php';
require_once 'inventory-revaluation.php';
require_once 'billing-treatment.php';
require_once 'stock-opname-journal.php';
require_once 'team-board.php';
// Seluruh audit operasional memakai WITA. Berkas router ini ikut deployment,
// sedangkan config.php sengaja tidak ditimpa agar kredensial hosting tetap aman.
try {
    $pdo->exec("SET time_zone = '+08:00'");
    ensureApiSupportTablesVersioned($pdo, 'api_support_20260829_goods_receipt_queue_v1');
    ensureApiSupportTablesVersioned($pdo, 'api_support_20260830_device_limits_v1');
    ensureApiSupportTablesVersioned($pdo, 'api_support_20260903_work_order_estimated_duration_v1');
    ensureApiSupportTablesVersioned($pdo, 'api_support_20260903_historical_stock_opname_v1');
    ensureApiSupportTablesVersioned($pdo, 'api_support_20260910_adjustment_details_v1');
    ensureApiSupportTablesVersioned($pdo, 'api_support_20260910_simple_opname_v1');
    ensureApiSupportTablesVersioned($pdo, 'api_support_20260910_coa_details_v1');
    ensureApiSupportTablesVersioned($pdo, 'api_support_20261209_work_order_quotation_note_v1');
    runVersionedApiBootstrap($pdo, 'api_support_20261116_branch_usage_account_mapping_v1', 'ensureBranchUsageAccountMappingSchema');
    runVersionedApiBootstrap($pdo, 'api_support_20261226_branch_account_mapping_v2', 'ensureBranchAccountMappingV2Schema');
    runVersionedApiBootstrap($pdo, 'api_support_20261116_item_usage_schema_v1', 'ensureItemUsageSchema');
    // v2 juga memperbaiki role pegawai yang sudah ada agar dapat mengisi dan
    // mem-posting Pemakaian Barang tanpa memberi akses koreksi HPP.
    runVersionedApiBootstrap($pdo, 'api_support_20261116_item_usage_permissions_v2', 'grantInitialItemUsagePermissions');
    runVersionedApiBootstrap($pdo, 'api_support_20261116_inventory_revaluation_v1', 'ensureInventoryRevaluationSchema');
    runVersionedApiBootstrap($pdo, 'api_support_20261117_billing_treatment_v2', 'ensureBillingTreatmentSchema');
    runVersionedApiBootstrap($pdo, 'api_support_20261124_report_permissions_v1', 'grantInitialReportPermissions');
    runVersionedApiBootstrap($pdo, 'api_support_20261215_team_board_v1', 'ensureTeamBoardSchema');
    runVersionedApiBootstrap($pdo, 'api_support_20261215_branch_person_v1', 'ensureBranchPersonSchema');
    runVersionedApiBootstrap($pdo, 'api_support_20261129_work_order_notes_v1', static function(PDO $pdo): void {
        $pdo->exec("CREATE TABLE IF NOT EXISTS work_order_notes (
            id VARCHAR(64) NOT NULL PRIMARY KEY,
            wo_id VARCHAR(64) NOT NULL,
            technician_id VARCHAR(64) NULL,
            technician_name VARCHAR(150) NOT NULL,
            note TEXT NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            KEY idx_work_order_notes_wo_created (wo_id,created_at,id),
            KEY idx_work_order_notes_technician (technician_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    });
    runVersionedApiBootstrap($pdo, 'api_support_20260915_customer_import_v1', static function(PDO $pdo): void {
        ensureCustomerImportSchema($pdo);
    });
    runVersionedApiBootstrap($pdo, 'customer_payment_term_days_v1', 'ensureCustomerPaymentTermSchema');
    $pdo->exec("CREATE TABLE IF NOT EXISTS journal_entries (id VARCHAR(64) PRIMARY KEY,entry_date DATE NOT NULL,entry_number VARCHAR(60) NOT NULL UNIQUE,description VARCHAR(500) NOT NULL,branch_id VARCHAR(64) NULL,source_type VARCHAR(30) NOT NULL DEFAULT 'manual',source_id VARCHAR(64) NULL,party_type VARCHAR(20) NULL,party_id VARCHAR(64) NULL,posted TINYINT(1) NOT NULL DEFAULT 1,status VARCHAR(20) NOT NULL DEFAULT 'Posted',created_by VARCHAR(64) NULL,posted_by VARCHAR(64) NULL,posted_at DATETIME NULL,reversal_of_id VARCHAR(64) NULL,void_reason VARCHAR(500) NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,INDEX idx_journal_date(entry_date),INDEX idx_journal_branch_date(branch_id,entry_date),INDEX idx_journal_party(party_type,party_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $journalColumns = array_column($pdo->query('SHOW COLUMNS FROM journal_entries')->fetchAll(), 'Field');
    if (!in_array('party_type', $journalColumns, true)) $pdo->exec("ALTER TABLE journal_entries ADD party_type VARCHAR(20) NULL AFTER source_id");
    if (!in_array('party_id', $journalColumns, true)) $pdo->exec("ALTER TABLE journal_entries ADD party_id VARCHAR(64) NULL AFTER party_type");
    $journalIndexes = array_column($pdo->query('SHOW INDEX FROM journal_entries')->fetchAll(), 'Key_name');
    if (!in_array('idx_journal_party', $journalIndexes, true)) $pdo->exec("CREATE INDEX idx_journal_party ON journal_entries (party_type, party_id)");
    $pdo->exec("CREATE TABLE IF NOT EXISTS journal_lines (id VARCHAR(64) PRIMARY KEY,journal_id VARCHAR(64) NOT NULL,account_id VARCHAR(64) NOT NULL,debit DECIMAL(18,2) NOT NULL DEFAULT 0,credit DECIMAL(18,2) NOT NULL DEFAULT 0,memo VARCHAR(500) NULL,INDEX idx_journal_line_journal(journal_id),INDEX idx_journal_line_account(account_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->exec("CREATE TABLE IF NOT EXISTS journal_postings (id VARCHAR(64) PRIMARY KEY,journal_id VARCHAR(64) NOT NULL,source_type VARCHAR(40) NOT NULL,source_id VARCHAR(64) NULL,posting_key VARCHAR(60) NOT NULL,status VARCHAR(20) NOT NULL DEFAULT 'Posted',created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE KEY uq_journal_posting(source_type,source_id,posting_key)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    // Perbaikan akun kas membaca journal_lines, jadi harus setelah tabel jurnal dibuat
    // (database baru) dan sebelum migrasi ledger pembayaran yang memakai pemetaannya.
    ensureCashAccountDetails($pdo);
    runVersionedApiBootstrap($pdo, 'api_support_20261013_customer_payment_ledger_v1', static function(PDO $pdo): void {
        $pdo->beginTransaction();
        try {
            migrateLegacyCustomerPaymentLedger($pdo);
            $pdo->commit();
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $error;
        }
    });
    runVersionedApiBootstrap($pdo, 'api_support_20261013_journal_party_v1', static function(PDO $pdo): void {
        migrateJournalPartyReferences($pdo);
    });
    runVersionedApiBootstrap($pdo, 'api_support_20261112_supplier_payment_direction_v1', static function(PDO $pdo): void {
        $pdo->exec("CREATE TABLE IF NOT EXISTS cash_ledger_repair_audit (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,journal_id VARCHAR(64) NOT NULL,repair_key VARCHAR(100) NOT NULL,snapshot_json LONGTEXT NOT NULL,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,UNIQUE KEY uq_cash_repair(journal_id,repair_key)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        $pdo->beginTransaction();
        try { repairSupplierPaymentJournals($pdo); $pdo->commit(); }
        catch(Throwable $e) { if($pdo->inTransaction())$pdo->rollBack();throw $e; }
    });
    // Opname satu langkah yang diterapkan sebelum 2026-12-11 belum punya jurnal GL.
    // Tiap dokumen punya transaksi sendiri; yang gagal dicatat 'skipped' di audit.
    runVersionedApiBootstrap($pdo, 'repair_20261211_simple_opname_journal_v1', static function(PDO $pdo): void {
        $pdo->exec("CREATE TABLE IF NOT EXISTS stock_opname_journal_repair_audit (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,adjustment_id VARCHAR(64) NOT NULL,adjustment_number VARCHAR(40) NULL,order_number VARCHAR(40) NULL,status VARCHAR(20) NOT NULL,journal_id VARCHAR(64) NULL,inventory_value DECIMAL(18,2) NULL,message VARCHAR(500) NULL,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,INDEX idx_opname_journal_repair_adjustment(adjustment_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        repairSimpleStockOpnameJournals($pdo);
    });
} catch (Throwable $e) {
    $errorReference = substr(hash('sha256', uniqid('', true)), 0, 10);
    error_log(sprintf(
        '[API bootstrap %s] %s in %s:%d',
        $errorReference,
        $e->getMessage(),
        $e->getFile(),
        $e->getLine()
    ));
    respondError('Server belum siap. Referensi: ' . $errorReference, 500);
}

$route = $_GET['route'] ?? '';
$method = $_SERVER['REQUEST_METHOD'];

// Split route into parts
$parts = explode('/', trim($route, '/'));
$resource = $parts[0] ?? '';
$id = $parts[1] ?? null;
$action = $parts[2] ?? null;

// Login adalah satu-satunya endpoint publik. Semua data bisnis harus melalui
// sesi server yang aktif; pemeriksaan di endpoint tetap dipertahankan sebagai
// lapisan tambahan untuk aturan yang lebih spesifik.
try {
$requestUser = null;
if ($resource !== 'login') {
    $requestUser = requireAuthenticatedUser($pdo);
}

// Master Supplier hanya boleh dikelola Owner atau role Administrator.
// Permission biasa tetap diperiksa setelah pembatasan role ini.
if ($requestUser && $resource === 'suppliers' && empty($requestUser['is_owner'])) {
    $roleStmt = $pdo->prepare('SELECT code,name FROM roles WHERE id=? AND is_active=1 LIMIT 1');
    $roleStmt->execute([$requestUser['role_id'] ?? '']);
    $supplierRole = $roleStmt->fetch();
    $roleCode = strtoupper(trim((string)($supplierRole['code'] ?? '')));
    $roleName = strtolower(trim((string)($supplierRole['name'] ?? '')));
    if ($roleCode !== 'ADM' && $roleName !== 'administrator') {
        respondError('Menu Supplier hanya tersedia untuk Owner dan Administrator', 403);
    }
}

// Hak akses dasar per modul dan metode HTTP. Endpoint dengan alur khusus
// (pembayaran, AI, sesi) melakukan pemeriksaan tambahan di dalam endpoint.
$permissionByResource = [
    'branches' => 'branch', 'roles' => 'role', 'users' => 'user',
    'customers' => 'customer', 'customer-people' => 'customer', 'vehicles' => 'vehicle',
    'suppliers' => 'supplier', 'items' => 'item',
    'item-categories' => 'item', 'item-brands' => 'item', 'warehouses' => 'item', 'stock-movements' => 'item', 'stock-adjustments' => 'item',
    'warehouse-transfers' => 'item', 'purchase-requests' => 'request',
    'work-orders' => 'wo', 'sales-invoices' => 'invoice',
    'goods-receipts' => 'receipt', 'purchase-invoices' => 'purchase',
];
if ($requestUser && isset($permissionByResource[$resource])) {
    $operationByMethod = ['GET' => 'view', 'POST' => 'create', 'PUT' => 'edit', 'PATCH' => 'edit', 'DELETE' => 'delete'];
    $operation = $operationByMethod[$method] ?? null;
    if ($operation !== null) {
        $permission = ($resource === 'work-orders' && $action === 'notes' && $method === 'POST')
            ? 'wo:edit'
            : (($resource === 'purchase-invoices' && $action === 'payments')
            ? 'purchase:pay'
            : (($resource === 'purchase-requests' && $action === 'status' && $method === 'POST')
                ? 'request:edit'
            : (($resource === 'customer-people' && $method !== 'GET')
                ? 'customer:edit'
                : $permissionByResource[$resource] . ':' . $operation)));
        // Petugas penerimaan boleh membuat master barang sementara. Barang ini
        // tetap Pending sampai diverifikasi Administrator/Owner.
        if ($resource === 'items' && $method === 'POST' && !authenticatedUserHasPermission($pdo, $requestUser, $permission)) {
            $permission = 'receipt:create';
        }
        if ($resource === 'goods-receipts' && $action === 'supplier') {
            if (!authenticatedUserCanMapReceiptSupplier($pdo, $requestUser)) {
                respondError('Anda tidak memiliki izin memetakan supplier penerimaan', 403);
            }
        } else {
            requireAuthenticatedUserPermission($pdo, $requestUser, $permission);
        }
    }
}

if ($requestUser && $resource === 'settings') {
    requireAuthenticatedUserPermission($pdo, $requestUser, $method === 'GET' ? 'settings:view' : 'settings:edit');
}
if ($requestUser && $resource === 'ai-settings') {
    // Status/model AI diperlukan oleh semua pemakai Asisten AI. API key tetap
    // tidak pernah dikirim dan perubahan konfigurasi hanya untuk pengelola.
    requireAuthenticatedUserPermission($pdo, $requestUser, $method === 'GET' ? 'ai:view' : 'settings:edit');
}
if ($requestUser && $resource === 'ai-chat') {
    requireAuthenticatedUserPermission($pdo, $requestUser, 'ai:view');
}
if ($requestUser && $resource === 'receipt-ai-settings') {
    requireAuthenticatedUserPermission($pdo, $requestUser, $method === 'GET' ? 'invoice:view' : 'settings:edit');
}
if ($requestUser && $resource === 'historical-entries') {
    requireAuthenticatedUserPermission($pdo, $requestUser, 'invoice:create');
}
if ($requestUser && $resource === 'receipt-ocr') {
    requireAuthenticatedUserPermission($pdo, $requestUser, 'invoice:create');
}
if ($requestUser && in_array($resource, ['chart-of-accounts', 'cash-accounts', 'branch-account-settings', 'branch-deposits'], true)) {
    if ($method === 'GET' && in_array($resource, ['cash-accounts','branch-account-settings'], true)) {
        // Pengguna pembayaran perlu membaca akun kas/bank untuk mengisi penerimaan,
        // meskipun tidak diberi akses ke laporan keuangan.
        if (!authenticatedUserHasPermission($pdo, $requestUser, 'report:view')
            && !authenticatedUserHasPermission($pdo, $requestUser, 'payment:view')
            && !authenticatedUserHasPermission($pdo, $requestUser, 'payment:create')
            && !authenticatedUserHasPermission($pdo, $requestUser, 'purchase:pay')
            && !authenticatedUserHasPermission($pdo, $requestUser, 'settings:view')) {
            requireAuthenticatedUserPermission($pdo, $requestUser, 'report:view');
        }
    } elseif ($method === 'GET' && $resource === 'chart-of-accounts' && authenticatedUserHasPermission($pdo, $requestUser, 'settings:view')) {
        // Pengaturan cabang perlu membaca akun beban detail untuk pemetaan.
    } elseif ($resource === 'branch-deposits' && in_array($method, ['GET','POST'], true)
        && authenticatedUserHasPermission($pdo, $requestUser, 'cash:deposit')) {
        // Kasir boleh melihat tunai cabangnya dan mengirim setoran; verifikasi tetap settings:edit.
    } else {
        requireAuthenticatedUserPermission($pdo, $requestUser, $method === 'GET' ? 'report:view' : 'settings:edit');
    }
}
if ($requestUser && $resource === 'opening-balances') {
    requireAuthenticatedUserPermission($pdo, $requestUser, 'settings:edit');
}
if ($requestUser && $resource === 'branch-targets') {
    if (!authenticatedUserIsOwnerOrAdministrator($pdo, $requestUser)) {
        requireAuthenticatedUserPermission($pdo, $requestUser, 'report:view');
        if (!authenticatedUserHasPermission($pdo, $requestUser, 'invoice:view')
            && !authenticatedUserHasPermission($pdo, $requestUser, 'payment:view')) {
            respondError('Akun tidak memiliki izin melihat data faktur', 403);
        }
    }
}
if ($requestUser && $resource === 'schema-status' && !authenticatedUserIsOwnerOrAdministrator($pdo, $requestUser)) {
    respondError('Status migrasi hanya untuk Owner dan Administrator', 403);
}
if ($requestUser && $resource === 'transaction-backup' && empty($requestUser['is_owner'])) {
    respondError('Backup dan restore transaksi hanya dapat dilakukan Owner', 403);
}

// ==========================================================
// ROUTING
// ==========================================================
    switch ($resource) {
        // ----- AUTH -----
        case 'login':
            require 'endpoints/auth.php';
            break;
        case 'logout':
            require 'endpoints/logout.php';
            break;

        // ----- BRANCHES -----
        case 'team-board':
            require 'endpoints/team-board.php';
            break;

        case 'branches':
            require 'endpoints/branches.php';
            break;

        // ----- ROLES -----
        case 'roles':
            require 'endpoints/roles.php';
            break;

        // ----- USERS -----
        case 'users':
            require 'endpoints/users.php';
            break;
        case 'user-sessions':
            require 'endpoints/user-sessions.php';
            break;
        case 'warehouses':
            require 'endpoints/warehouses.php';
            break;
        case 'stock-movements':
            require 'endpoints/stock-movements.php';
            break;
        case 'stock-movement-verifications':
            require 'endpoints/stock-movement-verifications.php';
            break;
        case 'inventory-reports':
            require 'endpoints/inventory-reports.php';
            break;
        case 'stock-adjustments':
            require 'endpoints/stock-adjustments.php';
            break;
        case 'item-usages':
            require 'endpoints/item-usages.php';
            break;
        case 'purchase-requests':
            require 'endpoints/purchase-requests.php';
            break;
        case 'warehouse-transfers':
            require 'endpoints/warehouse-transfers.php';
            break;
        case 'stock-count-report':
            require 'endpoints/stock-count-report.php';
            break;
        case 'stock-opnames':
            require 'endpoints/stock-opnames.php';
            break;

        // ----- CUSTOMERS -----
        case 'customers':
            require 'endpoints/customers.php';
            break;
        case 'customer-contacts':
            require 'endpoints/customer-contacts.php';
            break;
        case 'customer-people':
            require 'endpoints/customer-people.php';
            break;

        // ----- VEHICLES -----
        case 'vehicles':
            require 'endpoints/vehicles.php';
            break;
        case 'vehicle-catalog':
            require 'endpoints/vehicle-catalog.php';
            break;

        // ----- SUPPLIERS -----
        case 'suppliers':
            require 'endpoints/suppliers.php';
            break;

        // ----- ITEMS -----
        case 'items':
            require 'endpoints/items.php';
            break;

        // ----- ITEM CATEGORIES -----
        case 'item-categories':
            require 'endpoints/item-categories.php';
            break;
        case 'item-brands':
            require 'endpoints/item-brands.php';
            break;

        // ----- WORK ORDERS -----
        case 'work-orders':
            require 'endpoints/work-orders.php';
            break;

        // ----- SALES INVOICES -----
        case 'sales-invoices':
            require 'endpoints/sales-invoices.php';
            break;
        case 'transaction-activity-logs':
            require 'endpoints/transaction-activity-logs.php';
            break;
        case 'customer-payments':
            require 'endpoints/customer-payments.php';
            break;
        case 'historical-entries':
            require 'endpoints/historical-entries.php';
            break;
        case 'receipt-ocr':
            require 'endpoints/receipt-ocr.php';
            break;
        case 'cash-accounts':
            require 'endpoints/cash-accounts.php';
            break;
        case 'cash-bank-report':
            require 'endpoints/cash-bank-report.php';
            break;
        case 'profit-loss-report':
            require 'endpoints/profit-loss-report.php';
            break;
        case 'branch-deposits':
            require 'endpoints/branch-deposits.php';
            break;
        case 'chart-of-accounts':
            require 'endpoints/chart-of-accounts.php';
            break;
        case 'general-ledger':
            require 'endpoints/general-ledger.php';
            break;
        case 'journal-entries':
            require 'endpoints/journal-entries.php';
            break;
        case 'opening-balances':
            require 'endpoints/opening-balances.php';
            break;
        case 'branch-account-settings':
            require 'endpoints/branch-account-settings.php';
            break;
        case 'performance-bonus':
            require 'endpoints/performance-bonus.php';
            break;
        case 'data-maintenance':
            require 'endpoints/data-maintenance.php';
            break;
        case 'schema-status':
            require 'endpoints/schema-status.php';
            break;
        case 'transaction-backup':
            require 'endpoints/transaction-backup.php';
            break;

        // ----- GOODS RECEIPTS -----
        case 'goods-receipts':
            require 'endpoints/goods-receipts.php';
            break;

        // ----- PURCHASE INVOICES -----
        case 'purchase-invoices':
            require 'endpoints/purchase-invoices.php';
            break;

        // ----- ALL DATA (untuk load awal) -----
        case 'all-data':
            require 'endpoints/all-data.php';
            break;

        case 'settings':
            require 'endpoints/settings.php';
            break;

        case 'branch-targets':
            require 'endpoints/branch-targets.php';
            break;

        case 'ai-settings':
            require 'endpoints/ai-settings.php';
            break;

        case 'receipt-ai-settings':
            require 'endpoints/receipt-ai-settings.php';
            break;

        case 'ai-chat':
            require 'endpoints/ai-chat.php';
            break;

        // ----- API INFO -----
        case '':
        case 'info':
            respondSuccess([
                'app' => 'Dokter AC Mobil API',
                'version' => '1.0.0',
                'endpoints' => [
                    'POST /login',
                    'GET /branches',
                    'GET /roles',
                    'GET|POST|PUT|DELETE /users',
                    'GET|POST|PUT|DELETE /customers',
                    'GET|POST|PUT|DELETE /vehicles',
                    'GET|POST|PUT|DELETE /suppliers',
                    'GET|POST|PUT|DELETE /items',
                    'GET|POST|PUT|DELETE /item-categories',
                    'GET|POST|PUT|DELETE /work-orders',
                    'GET|POST|PUT|DELETE /sales-invoices',
                    'GET|POST|PUT|DELETE /goods-receipts',
                    'GET|POST|PUT|DELETE /purchase-invoices',
                    'GET /all-data (load semua data sekaligus)',
                ]
            ]);
            break;

        default:
            respondError('Endpoint not found: ' . $resource, 404);
    }
} catch (Throwable $e) {
    $errorReference = substr(hash('sha256', uniqid('', true)), 0, 10);
    error_log(sprintf(
        'API request failed [%s] %s in %s:%d',
        $errorReference,
        $e->getMessage(),
        $e->getFile(),
        $e->getLine()
    ));
    respondError('Server error. Referensi: ' . $errorReference, 500);
}
