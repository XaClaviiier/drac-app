<?php
require_once __DIR__ . '/cash-ledger.php';
require_once __DIR__ . '/account-ledger.php';
require_once __DIR__ . '/inventory-cost.php';
require_once __DIR__ . '/role-guard.php';
require_once __DIR__ . '/branch-setup.php';
// Helper API ditempatkan terpisah agar pembaruan fungsi tidak perlu
// menimpa config.php yang berisi kredensial database hosting.

function normalizeVehiclePlate(string $value): string {
    return strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $value));
}

function normalizeBoundedDecimalInteger(mixed $value, string $minimum, string $maximum, string $label): string {
    if(is_bool($value)||(!is_int($value)&&!is_string($value)))throw new InvalidArgumentException($label.' bukan bilangan bulat yang valid.');
    if(is_string($value)&&$value!==trim($value))throw new InvalidArgumentException($label.' bukan bilangan bulat yang valid.');
    $raw=trim((string)$value);
    if(!preg_match('/^-?\d+$/',$raw))throw new InvalidArgumentException($label.' bukan bilangan bulat yang valid.');
    $negative=str_starts_with($raw,'-');
    $digits=ltrim($negative?substr($raw,1):$raw,'0');
    if($digits==='')$digits='0';
    $canonical=$negative&&$digits!=='0'?'-'.$digits:$digits;
    $compare=static function(string $left,string $right):int{
        $leftNegative=str_starts_with($left,'-');$rightNegative=str_starts_with($right,'-');
        if($leftNegative!==$rightNegative)return $leftNegative?-1:1;
        $leftDigits=$leftNegative?substr($left,1):$left;$rightDigits=$rightNegative?substr($right,1):$right;
        $magnitude=strlen($leftDigits)<=>strlen($rightDigits);
        if($magnitude===0)$magnitude=strcmp($leftDigits,$rightDigits)<=>0;
        return $leftNegative?-$magnitude:$magnitude;
    };
    if($compare($canonical,$minimum)<0||$compare($canonical,$maximum)>0)throw new InvalidArgumentException($label.' berada di luar batas yang didukung.');
    return $canonical;
}

function parseBoundedDecimalInteger(mixed $value, string $minimum, string $maximum, string $label): int {
    $canonical=normalizeBoundedDecimalInteger($value,$minimum,$maximum,$label);
    return (int)$canonical;
}

function formatWitaTimestamp($value): ?string {
    if ($value === null || trim((string)$value) === '') return null;
    try {
        return (new DateTimeImmutable((string)$value, new DateTimeZone('Asia/Makassar')))
            ->format(DateTimeInterface::ATOM);
    } catch (Throwable $error) {
        return (string)$value;
    }
}

function seedChartOfAccounts(PDO $pdo): array {
    $pdo->exec("CREATE TABLE IF NOT EXISTS app_schema_migrations (
        migration_key VARCHAR(100) PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $migrationKey = 'coa_excel_structure_v1';
    $checkMigration = $pdo->prepare('SELECT COUNT(*) FROM app_schema_migrations WHERE migration_key=?');
    $checkMigration->execute([$migrationKey]);
    if ((int)$checkMigration->fetchColumn() > 0) {
        $ids = [];
        foreach ($pdo->query('SELECT id,code FROM chart_of_accounts')->fetchAll() as $row) $ids[$row['code']] = $row['id'];
        return $ids;
    }
    $rows = require __DIR__ . '/coa-seed.php';
    $typeMap = [
        'BANK'=>'Asset','OCAS'=>'Asset','AREC'=>'Asset','INTR'=>'Asset','FASS'=>'Asset','DEPR'=>'Asset',
        'LTLY'=>'Liability','OCLY'=>'Liability','APAY'=>'Liability','EQTY'=>'Equity',
        'REVE'=>'Revenue','OINC'=>'Revenue','EXPS'=>'Expense','OEXP'=>'Expense','COGS'=>'Expense',
    ];
    $creditTypes = ['DEPR','LTLY','OCLY','APAY','EQTY','REVE','OINC'];
    $find = $pdo->prepare('SELECT id FROM chart_of_accounts WHERE code=?');
    $insert = $pdo->prepare('INSERT INTO chart_of_accounts(id,code,name,account_type,parent_id,normal_balance,is_active) VALUES(?,?,?,?,NULL,?,?)');
    $update = $pdo->prepare('UPDATE chart_of_accounts SET name=?,account_type=?,normal_balance=?,is_active=? WHERE id=?');
    $ids = [];
    foreach ($rows as [$code,$sourceType,$name,$parentCode,$active]) {
        $find->execute([$code]);
        $id = $find->fetchColumn();
        $accountType = $typeMap[$sourceType] ?? 'Asset';
        $normal = in_array($sourceType,$creditTypes,true) ? 'Credit' : 'Debit';
        if (!$id) {
            $id = 'COA-' . strtoupper(substr(hash('sha256',$code),0,20));
            $insert->execute([$id,$code,$name,$accountType,$normal,$active]);
        } else {
            $update->execute([$name,$accountType,$normal,$active,$id]);
        }
        $ids[$code] = $id;
    }
    $parentUpdate = $pdo->prepare('UPDATE chart_of_accounts SET parent_id=? WHERE id=?');
    foreach ($rows as [$code,$sourceType,$name,$parentCode]) {
        $parentUpdate->execute([$parentCode ? ($ids[$parentCode] ?? null) : null,$ids[$code]]);
    }
    $markMigration = $pdo->prepare('INSERT INTO app_schema_migrations(migration_key) VALUES(?)');
    $markMigration->execute([$migrationKey]);
    return $ids;
}

function alignChartOfAccountsWithAccurate(PDO $pdo): void {
    // v2 mengulang alignment untuk database yang sudah pernah menjalankan v1
    // tetapi masih memiliki detail_type kosong. Nilai saldo dan jurnal tidak
    // disentuh; yang diperbaiki hanya metadata akun agar sama dengan Accurate.
    $migrationKey = 'coa_accurate_alignment_v2';
    $check = $pdo->prepare('SELECT COUNT(*) FROM app_schema_migrations WHERE migration_key=?');
    $check->execute([$migrationKey]);
    if ((int)$check->fetchColumn() > 0) return;

    $rows = require __DIR__ . '/coa-seed.php';
    $detailMap = [
        'BANK'=>'Kas & Bank', 'AREC'=>'Piutang Usaha', 'INTR'=>'Persediaan',
        'OCAS'=>'Aset Lancar Lainnya', 'FASS'=>'Aset Tetap', 'DEPR'=>'Akumulasi Penyusutan',
        'APAY'=>'Utang Usaha', 'OCLY'=>'Liabilitas Jangka Pendek', 'LTLY'=>'Liabilitas Jangka Panjang',
        'EQTY'=>'Modal', 'REVE'=>'Pendapatan', 'COGS'=>'Beban Pokok Penjualan',
        'EXPS'=>'Beban', 'OEXP'=>'Beban Lainnya', 'OINC'=>'Pendapatan Lainnya',
    ];
    $codes = [];
    $update = $pdo->prepare('UPDATE chart_of_accounts SET name=?,account_type=?,normal_balance=?,is_active=1,detail_type=?,revision=revision+1 WHERE code=?');
    $creditTypes = ['DEPR','LTLY','OCLY','APAY','EQTY','REVE','OINC'];
    foreach ($rows as [$code,$sourceType,$name]) {
        $detailType = $detailMap[$sourceType] ?? null;
        if ($detailType === null) continue;
        $accountType = in_array($sourceType, ['LTLY','OCLY','APAY'], true) ? 'Liability'
            : (in_array($sourceType, ['EQTY'], true) ? 'Equity'
            : (in_array($sourceType, ['REVE','OINC'], true) ? 'Revenue'
            : (in_array($sourceType, ['EXPS','OEXP','COGS'], true) ? 'Expense' : 'Asset')));
        $normal = in_array($sourceType, $creditTypes, true) ? 'Credit' : 'Debit';
        $update->execute([$name,$accountType,$normal,$detailType,$code]);
        $codes[] = $code;
    }
    if ($codes) {
        $marks = implode(',', array_fill(0, count($codes), '?'));
        $pdo->prepare("UPDATE chart_of_accounts SET is_active=0 WHERE code NOT IN ($marks)")->execute($codes);
    }
    $pdo->prepare('INSERT INTO app_schema_migrations(migration_key) VALUES(?)')->execute([$migrationKey]);
}

function findVehicleByNormalizedPlate(PDO $pdo, string $plate, ?string $excludeId = null): ?array {
    $rows = $pdo->query("SELECT id, plate_number, customer_name FROM vehicles")->fetchAll();
    foreach ($rows as $row) {
        if ($excludeId !== null && (string)$row['id'] === $excludeId) continue;
        if (normalizeVehiclePlate((string)$row['plate_number']) === $plate) return $row;
    }
    return null;
}

function assertVehicleColorClear(array $vehicle): void {
    $vehicleColor = strtolower(trim((string)($vehicle['color'] ?? '')));
    if ($vehicleColor === '' || $vehicleColor === 'lainnya') {
        throw new InvalidArgumentException('Warna kendaraan belum jelas. Lengkapi warna sebenarnya pada Register Kendaraan sebelum membuat transaksi.');
    }
}

function resolveCustomerVehicle(
    PDO $pdo,
    string $customerRefId,
    string $vehicleRefId,
    bool $forUpdate = false,
    bool $requireClearColor = true
): array {
    if ($customerRefId === '' || $vehicleRefId === '') {
        throw new InvalidArgumentException('Pelanggan dan kendaraan wajib dipilih dari data master.');
    }
    $lock = $forUpdate ? ' FOR UPDATE' : '';
    $customerStmt = $pdo->prepare("SELECT id, customer_code, COALESCE(NULLIF(TRIM(company_name),''),name) AS name FROM customers WHERE id = ?" . $lock);
    $customerStmt->execute([$customerRefId]);
    $customer = $customerStmt->fetch();
    if (!$customer) throw new InvalidArgumentException('Data pelanggan tidak ditemukan.');

    $vehicleStmt = $pdo->prepare("SELECT id, plate_number, brand, model, year, color, customer_id FROM vehicles WHERE id = ?" . $lock);
    $vehicleStmt->execute([$vehicleRefId]);
    $vehicle = $vehicleStmt->fetch();
    if (!$vehicle) throw new InvalidArgumentException('Data kendaraan tidak ditemukan.');
    if ($requireClearColor) assertVehicleColorClear($vehicle);
    if ((string)$vehicle['customer_id'] !== (string)$customer['id']) {
        throw new InvalidArgumentException('Kendaraan yang dipilih bukan milik pelanggan tersebut.');
    }
    return [$customer, $vehicle];
}

function assertNoActiveWorkOrder(PDO $pdo, string $vehicleRefId, ?string $excludeWoId = null): void {
    $sql = "SELECT wo_number FROM work_orders
            WHERE vehicle_ref_id = ?
              AND status IN ('Register', 'Proses')
              AND COALESCE(TRIM(continued_to_wo_id), '') = ''";
    $params = [$vehicleRefId];
    if ($excludeWoId !== null) {
        $sql .= " AND id <> ?";
        $params[] = $excludeWoId;
    }
    $sql .= " LIMIT 1 FOR UPDATE";
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $activeNumber = $stmt->fetchColumn();
    if ($activeNumber) throw new DomainException("Kendaraan masih memiliki WO aktif: {$activeNumber}.");
}

function runInventoryLedgerBackfill(PDO $pdo, string $migrationKey, callable $backfill): void {
    $check=$pdo->prepare('SELECT COUNT(*) FROM app_schema_migrations WHERE migration_key=?');
    $check->execute([$migrationKey]);
    if((int)$check->fetchColumn()>0)return;
    $pdo->beginTransaction();
    try{
        lockInventoryMutation($pdo);
        $lockedCheck=$pdo->prepare('SELECT migration_key FROM app_schema_migrations WHERE migration_key=? FOR UPDATE');
        $lockedCheck->execute([$migrationKey]);
        if($lockedCheck->fetchColumn()){$pdo->commit();return;}
        $backfill($pdo);
        $pdo->prepare('INSERT INTO app_schema_migrations(migration_key) VALUES(?)')->execute([$migrationKey]);
        $pdo->commit();
    }catch(Throwable $error){
        if($pdo->inTransaction())$pdo->rollBack();
        throw $error;
    }
}

function ensureInventoryLedgerReady(PDO $pdo): void {
    if(!$pdo->query("SHOW TABLES LIKE 'sales_invoices'")->fetch()||!$pdo->query("SHOW TABLES LIKE 'goods_receipts'")->fetch())return;
    $salesItemColumns=array_column($pdo->query('SHOW COLUMNS FROM sales_invoice_items')->fetchAll(),'Field');
    if(!in_array('warehouse_id',$salesItemColumns,true))$pdo->exec('ALTER TABLE sales_invoice_items ADD warehouse_id VARCHAR(20) NULL AFTER item_id');
    $receiptColumns=array_column($pdo->query('SHOW COLUMNS FROM goods_receipts')->fetchAll(),'Field');
    if(!in_array('warehouse_id',$receiptColumns,true))$pdo->exec('ALTER TABLE goods_receipts ADD warehouse_id VARCHAR(20) NULL AFTER branch_id');
    if(!in_array('source_type',$receiptColumns,true))$pdo->exec("ALTER TABLE goods_receipts ADD source_type VARCHAR(30) NOT NULL DEFAULT 'Supplier' AFTER warehouse_id");
    if(!in_array('source_warehouse_id',$receiptColumns,true))$pdo->exec('ALTER TABLE goods_receipts ADD source_warehouse_id VARCHAR(20) NULL AFTER source_type');

    $unsupportedLegacyQuantity=$pdo->query("SELECT 1 FROM sales_invoice_items WHERE qty=-2147483648 UNION ALL SELECT 1 FROM goods_receipt_items WHERE qty=-2147483648 LIMIT 1")->fetchColumn();
    if($unsupportedLegacyQuantity!==false)throw new DomainException('Legacy quantity minimum INT tidak dapat dinormalisasi');

    runInventoryLedgerBackfill($pdo,'backfill_sales_stock_journal_20260820_v1',static function(PDO $pdo):void{
        $pdo->exec("UPDATE sales_invoice_items d JOIN sales_invoices i ON i.id=d.invoice_id JOIN warehouses w ON w.branch_id=i.branch_id AND w.is_default=1 AND w.is_active=1 SET d.warehouse_id=w.id WHERE d.warehouse_id IS NULL OR d.warehouse_id=''");
        $pdo->exec("INSERT IGNORE INTO stock_movements(id,item_id,source_warehouse_id,destination_warehouse_id,quantity,movement_type,reference_type,reference_id,reference_number,notes,created_by,occurred_at,idempotency_key)
            SELECT CONCAT('MOV-BFS-',d.id),d.item_id,IF(d.qty>0,d.warehouse_id,NULL),IF(d.qty<0,d.warehouse_id,NULL),ABS(d.qty),'sale','sales_invoice',i.id,i.invoice_number,CONCAT('Migrasi penjualan ',i.invoice_number),NULL,CONCAT(i.date,' 12:00:00'),CONCAT('legacy-sales:',d.id)
            FROM sales_invoice_items d JOIN sales_invoices i ON i.id=d.invoice_id JOIN items m ON m.id=d.item_id
            WHERE m.type='Persediaan' AND d.item_id IS NOT NULL AND d.warehouse_id IS NOT NULL AND d.qty<>0 AND COALESCE(i.backdate_reason,'')<>'Input Cepat Historis (stok tidak dipotong)'");
        $pdo->exec("INSERT INTO warehouse_stocks (warehouse_id,item_id,quantity,reserved_quantity,stock_version)
            SELECT DISTINCT d.warehouse_id,d.item_id,0,0,1 FROM sales_invoice_items d JOIN sales_invoices i ON i.id=d.invoice_id JOIN items m ON m.id=d.item_id
            WHERE m.type='Persediaan' AND d.item_id IS NOT NULL AND d.warehouse_id IS NOT NULL AND d.qty<>0 AND COALESCE(i.backdate_reason,'')<>'Input Cepat Historis (stok tidak dipotong)'
            ON DUPLICATE KEY UPDATE stock_version=stock_version+1");
    });

    runInventoryLedgerBackfill($pdo,'backfill_receipt_stock_journal_20260820_v1',static function(PDO $pdo):void{
        $pdo->exec("UPDATE goods_receipts r JOIN warehouses w ON w.branch_id=r.branch_id AND w.is_default=1 AND w.is_active=1 SET r.warehouse_id=w.id WHERE r.warehouse_id IS NULL OR r.warehouse_id=''");
        $pdo->exec("INSERT IGNORE INTO stock_movements(id,item_id,source_warehouse_id,destination_warehouse_id,quantity,movement_type,reference_type,reference_id,reference_number,notes,created_by,occurred_at,idempotency_key)
            SELECT CONCAT('MOV-BFR-',d.id),d.item_id,IF(d.qty<0,r.warehouse_id,IF(r.source_type='Transfer Gudang',r.source_warehouse_id,NULL)),IF(d.qty<0,IF(r.source_type='Transfer Gudang',r.source_warehouse_id,NULL),r.warehouse_id),ABS(d.qty),IF(r.source_type='Transfer Gudang','transfer','receipt'),'goods_receipt',r.id,r.receipt_number,CONCAT('Migrasi penerimaan ',r.receipt_number),NULL,CONCAT(r.date,' 12:00:00'),CONCAT('legacy-receipt:',d.id)
            FROM goods_receipt_items d JOIN goods_receipts r ON r.id=d.receipt_id JOIN items i ON i.id=d.item_id
            WHERE r.status IN ('Diterima','Difakturkan','Sebagian') AND i.type='Persediaan' AND r.warehouse_id IS NOT NULL AND d.qty<>0");
        $pdo->exec("INSERT INTO warehouse_stocks (warehouse_id,item_id,quantity,reserved_quantity,stock_version)
            SELECT pairs.warehouse_id,pairs.item_id,0,0,1 FROM (
                SELECT DISTINCT r.warehouse_id AS warehouse_id,d.item_id FROM goods_receipt_items d JOIN goods_receipts r ON r.id=d.receipt_id JOIN items i ON i.id=d.item_id WHERE r.status IN ('Diterima','Difakturkan','Sebagian') AND i.type='Persediaan' AND r.warehouse_id IS NOT NULL AND d.qty<>0
                UNION
                SELECT DISTINCT r.source_warehouse_id AS warehouse_id,d.item_id FROM goods_receipt_items d JOIN goods_receipts r ON r.id=d.receipt_id JOIN items i ON i.id=d.item_id WHERE r.status IN ('Diterima','Difakturkan','Sebagian') AND i.type='Persediaan' AND r.source_type='Transfer Gudang' AND r.source_warehouse_id IS NOT NULL AND d.qty<>0
            ) pairs ON DUPLICATE KEY UPDATE stock_version=stock_version+1");
    });

    if($pdo->query("SHOW TABLES LIKE 'warehouse_transfers'")->fetch()&&$pdo->query("SHOW TABLES LIKE 'warehouse_transfer_items'")->fetch()){
        runInventoryLedgerBackfill($pdo,'repair_transfer_stock_journal_20260820_v1',static function(PDO $pdo):void{
            $pdo->exec("UPDATE stock_movements m JOIN warehouse_transfers t ON m.notes=CONCAT('Kirim ',t.transfer_number) SET m.movement_type='transfer_send',m.reference_type='warehouse_transfer',m.reference_id=t.id,m.reference_number=t.transfer_number WHERE m.reference_id IS NULL");
            $pdo->exec("UPDATE stock_movements m JOIN warehouse_transfers t ON m.notes=CONCAT('Terima ',t.transfer_number) SET m.movement_type='transfer_receive',m.reference_type='warehouse_transfer',m.reference_id=t.id,m.reference_number=t.transfer_number WHERE m.reference_id IS NULL");
            $pdo->exec("INSERT IGNORE INTO stock_movements(id,item_id,source_warehouse_id,destination_warehouse_id,quantity,movement_type,reference_type,reference_id,reference_number,notes,created_by,created_at) SELECT CONCAT('MOV-BFTS-',d.id),d.item_id,t.source_warehouse_id,t.destination_warehouse_id,d.qty_sent,'transfer_send','warehouse_transfer',t.id,t.transfer_number,CONCAT('Migrasi kirim ',t.transfer_number),t.created_by,COALESCE(t.sent_at,t.created_at) FROM warehouse_transfer_items d JOIN warehouse_transfers t ON t.id=d.transfer_id WHERE t.status NOT IN('Draft','Dibatalkan') AND NOT EXISTS(SELECT 1 FROM stock_movements m WHERE m.reference_type='warehouse_transfer' AND m.reference_id=t.id AND m.item_id=d.item_id AND m.movement_type='transfer_send')");
            $pdo->exec("INSERT IGNORE INTO stock_movements(id,item_id,source_warehouse_id,destination_warehouse_id,quantity,movement_type,reference_type,reference_id,reference_number,notes,created_by,created_at) SELECT CONCAT('MOV-BFTR-',d.id),d.item_id,t.source_warehouse_id,t.destination_warehouse_id,d.qty_received,'transfer_receive','warehouse_transfer',t.id,t.transfer_number,CONCAT('Migrasi terima ',t.transfer_number),t.created_by,COALESCE(t.received_at,t.updated_at) FROM warehouse_transfer_items d JOIN warehouse_transfers t ON t.id=d.transfer_id WHERE d.qty_received>0 AND t.status<>'Dibatalkan' AND NOT EXISTS(SELECT 1 FROM stock_movements m WHERE m.reference_type='warehouse_transfer' AND m.reference_id=t.id AND m.item_id=d.item_id AND m.movement_type='transfer_receive')");
        });
    }

    runInventoryLedgerBackfill($pdo,'canonicalize_signed_legacy_stock_journal_20260905_v2',static function(PDO $pdo):void{
        $pdo->exec("UPDATE stock_movements m JOIN sales_invoice_items d ON m.id=CONCAT('MOV-BFS-',d.id) SET m.source_warehouse_id=IF(d.qty>0,d.warehouse_id,NULL),m.destination_warehouse_id=IF(d.qty<0,d.warehouse_id,NULL),m.quantity=ABS(d.qty) WHERE d.qty<0");
        $pdo->exec("UPDATE stock_movements m JOIN goods_receipt_items d ON m.id=CONCAT('MOV-BFR-',d.id) JOIN goods_receipts r ON r.id=d.receipt_id SET m.source_warehouse_id=IF(d.qty<0,r.warehouse_id,IF(r.source_type='Transfer Gudang',r.source_warehouse_id,NULL)),m.destination_warehouse_id=IF(d.qty<0,IF(r.source_type='Transfer Gudang',r.source_warehouse_id,NULL),r.warehouse_id),m.quantity=ABS(d.qty) WHERE d.qty<0");
        $pdo->exec("INSERT INTO warehouse_stocks (warehouse_id,item_id,quantity,reserved_quantity,stock_version)
            SELECT affected.warehouse_id,affected.item_id,0,0,1 FROM (
                SELECT DISTINCT d.warehouse_id,d.item_id FROM sales_invoice_items d WHERE d.warehouse_id IS NOT NULL AND d.qty<0
                UNION
                SELECT DISTINCT r.warehouse_id,d.item_id FROM goods_receipt_items d JOIN goods_receipts r ON r.id=d.receipt_id WHERE r.warehouse_id IS NOT NULL AND d.qty<0
                UNION
                SELECT DISTINCT r.source_warehouse_id,d.item_id FROM goods_receipt_items d JOIN goods_receipts r ON r.id=d.receipt_id WHERE r.source_type='Transfer Gudang' AND r.source_warehouse_id IS NOT NULL AND d.qty<0
            ) affected ON DUPLICATE KEY UPDATE stock_version=stock_version+1");
    });

    runInventoryLedgerBackfill($pdo,'void_nonstock_historical_sales_20260905_v1',static function(PDO $pdo):void{
        $pdo->exec("INSERT INTO warehouse_stocks (warehouse_id,item_id,quantity,reserved_quantity,stock_version)
            SELECT affected.warehouse_id,affected.item_id,0,0,1 FROM (
                SELECT DISTINCT m.source_warehouse_id AS warehouse_id,m.item_id FROM stock_movements m JOIN sales_invoice_items d ON m.id=CONCAT('MOV-BFS-',d.id) JOIN sales_invoices i ON i.id=d.invoice_id WHERE i.backdate_reason='Input Cepat Historis (stok tidak dipotong)' AND m.is_voided=0 AND m.source_warehouse_id IS NOT NULL
                UNION
                SELECT DISTINCT m.destination_warehouse_id AS warehouse_id,m.item_id FROM stock_movements m JOIN sales_invoice_items d ON m.id=CONCAT('MOV-BFS-',d.id) JOIN sales_invoices i ON i.id=d.invoice_id WHERE i.backdate_reason='Input Cepat Historis (stok tidak dipotong)' AND m.is_voided=0 AND m.destination_warehouse_id IS NOT NULL
            ) affected ON DUPLICATE KEY UPDATE stock_version=stock_version+1");
        $pdo->exec("UPDATE stock_movements m JOIN sales_invoice_items d ON m.id=CONCAT('MOV-BFS-',d.id) JOIN sales_invoices i ON i.id=d.invoice_id SET m.is_voided=1 WHERE i.backdate_reason='Input Cepat Historis (stok tidak dipotong)' AND m.is_voided=0");
    });
}

function historicalWarehouseQuantitiesFromLedger(PDO $pdo, string $warehouseId, string $date): array {
    if($warehouseId===''||!preg_match('/^\d{4}-\d{2}-\d{2}$/',$date))throw new InvalidArgumentException('Parameter histori stok tidak valid');
    ensureInventoryLedgerReady($pdo);
    $quantities=[];
    // One consistent-read statement: never mix a pre-commit balance with a
    // post-commit journal. No transaction/isolation changes or new writer locks.
    $movements=$pdo->prepare("SELECT item_id,quantity,NULL AS source_warehouse_id,NULL AS destination_warehouse_id,NULL AS movement_type,1 AS is_current
        FROM warehouse_stocks WHERE warehouse_id=?
        UNION ALL
        SELECT item_id,quantity,source_warehouse_id,destination_warehouse_id,movement_type,0 AS is_current
        FROM stock_movements
        WHERE is_voided=0
          AND COALESCE(occurred_at,created_at)>CONCAT(?,' 23:59:59')
          AND (source_warehouse_id=? OR destination_warehouse_id=?)");
    $movements->execute([$warehouseId,$date,$warehouseId,$warehouseId]);
    foreach($movements->fetchAll() as $row){
        $itemId=(string)$row['item_id'];
        if((int)$row['is_current']===1){
            $quantities[$itemId]=($quantities[$itemId]??0)+(int)$row['quantity'];
            continue;
        }
        // Legacy opening imports stored signed INT quantities on destination-only rows.
        $quantity=parseBoundedDecimalInteger($row['quantity']??null,'-2147483648','2147483647','Kuantitas jurnal stok');
        $type=(string)$row['movement_type'];
        if(!array_key_exists($itemId,$quantities))$quantities[$itemId]=0;
        if((string)$row['source_warehouse_id'] === $warehouseId&&$type!=='transfer_receive')$quantities[$itemId]+=$quantity;
        if((string)$row['destination_warehouse_id'] === $warehouseId&&$type!=='transfer_send')$quantities[$itemId]-=$quantity;
    }
    return $quantities;
}

function ensureTableColumn(PDO $pdo, string $table, string $column, string $definition): void {
    if(!preg_match('/^[A-Za-z0-9_]+$/',$table)||!preg_match('/^[A-Za-z0-9_]+$/',$column)){
        throw new InvalidArgumentException('Nama tabel atau kolom bootstrap tidak valid.');
    }
    $columnStmt=$pdo->prepare("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?");
    $columnStmt->execute([$table,$column]);
    if($columnStmt->fetch())return;
    $pdo->exec("ALTER TABLE `".$table."` ADD COLUMN `".$column."` ".$definition);
}

function ensureItemMinimumStockSchema(PDO $pdo): void {
    runVersionedApiBootstrap($pdo, 'item_minimum_stock_v1', static function(PDO $pdo): void {
        ensureTableColumn($pdo, 'items', 'minimum_stock', 'INT NOT NULL DEFAULT 0 AFTER stock');
    });
    runVersionedApiBootstrap($pdo, 'item_target_stock_v1', static function(PDO $pdo): void {
        ensureTableColumn($pdo, 'items', 'target_stock', 'INT NULL AFTER minimum_stock');
    });
}

function ensureOwnedStockOpnameColumn(PDO $pdo, string $table, string $column, string $definition): void {
    if(!preg_match('/^[A-Za-z0-9_]+$/',$table)||!preg_match('/^[A-Za-z0-9_]+$/',$column)){
        throw new InvalidArgumentException('Nama tabel atau kolom ownership tidak valid.');
    }
    $pdo->exec("CREATE TABLE IF NOT EXISTS stock_opname_schema_ownership (
        component_type VARCHAR(20) NOT NULL, table_name VARCHAR(64) NOT NULL,
        component_name VARCHAR(64) NOT NULL, prior_definition LONGTEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY(component_type,table_name,component_name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    ensureTableColumn($pdo,'stock_opname_schema_ownership','prior_definition','LONGTEXT NULL AFTER component_name');
    $columnStmt=$pdo->prepare("SELECT COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,EXTRA,CHARACTER_SET_NAME,COLLATION_NAME,COLUMN_COMMENT FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?");
    $columnStmt->execute([$table,$column]);
    $existing=$columnStmt->fetch()?:null;
    $priorDefinition=null;
    if($existing){
        $priorDefinition=(string)$existing['COLUMN_TYPE'];
        if(!empty($existing['CHARACTER_SET_NAME']))$priorDefinition.=' CHARACTER SET '.$existing['CHARACTER_SET_NAME'].' COLLATE '.$existing['COLLATION_NAME'];
        $priorDefinition.=$existing['IS_NULLABLE']==='YES'?' NULL':' NOT NULL';
        if($existing['COLUMN_DEFAULT']===null){if($existing['IS_NULLABLE']==='YES')$priorDefinition.=' DEFAULT NULL';}
        // MySQL 5.7 exposes temporal expression defaults as unquoted metadata.
        elseif(preg_match('/\A(?:datetime|timestamp)(?:\([0-6]\))?\z/i',(string)$existing['COLUMN_TYPE'])
            &&preg_match('/\ACURRENT_TIMESTAMP(?:\([0-6]?\))?\z/i',(string)$existing['COLUMN_DEFAULT'])){
            $priorDefinition.=' DEFAULT '.$existing['COLUMN_DEFAULT'];
        }
        else $priorDefinition.=' DEFAULT '.$pdo->quote((string)$existing['COLUMN_DEFAULT']);
        if(!empty($existing['EXTRA']))$priorDefinition.=' '.$existing['EXTRA'];
        if((string)$existing['COLUMN_COMMENT']!=='')$priorDefinition.=' COMMENT '.$pdo->quote((string)$existing['COLUMN_COMMENT']);
    }
    // Intent disimpan sebelum DDL yang auto-commit. Bila koneksi putus setelah
    // ALTER, retry tetap tahu bahwa kolom tersebut dibuat oleh fitur ini.
    $pdo->prepare("INSERT IGNORE INTO stock_opname_schema_ownership(component_type,table_name,component_name,prior_definition) VALUES('column',?,?,?)")
        ->execute([$table,$column,$priorDefinition]);
    $pdo->exec("CREATE TABLE IF NOT EXISTS stock_opname_schema_value_backups (
        table_name VARCHAR(64) NOT NULL, column_name VARCHAR(64) NOT NULL,
        row_key VARCHAR(191) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY(table_name,column_name,row_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    if($existing&&$existing['IS_NULLABLE']==='YES'){
        $pdo->exec("INSERT IGNORE INTO stock_opname_schema_value_backups(table_name,column_name,row_key) SELECT ".$pdo->quote($table).", ".$pdo->quote($column).", CAST(id AS CHAR) FROM `".$table."` WHERE `".$column."` IS NULL");
    }
    if($existing)return;
    ensureTableColumn($pdo,$table,$column,$definition);
}

function assertCompatibleStockCountResultItemIndex(PDO $pdo): bool {
    if (!$pdo->query("SHOW TABLES LIKE 'stock_count_result_items'")->fetch()) return false;
    $indexes=$pdo->query("SHOW INDEX FROM stock_count_result_items WHERE Key_name='uq_stock_count_result_item'")->fetchAll();
    usort($indexes,static fn(array $a,array $b):int=>(int)$a['Seq_in_index']<=>(int)$b['Seq_in_index']);
    $isValid=count($indexes)===2
        &&(int)$indexes[0]['Non_unique']===0
        &&(int)$indexes[0]['Seq_in_index']===1
        &&(string)$indexes[0]['Column_name']==='result_id'
        &&$indexes[0]['Sub_part']===null
        &&(int)$indexes[1]['Seq_in_index']===2
        &&(string)$indexes[1]['Column_name']==='item_id'
        &&$indexes[1]['Sub_part']===null;
    if($indexes&&!$isValid)throw new RuntimeException('Index uq_stock_count_result_item memiliki definisi yang tidak kompatibel.');
    return $isValid;
}

function ensureCanonicalStockCountResultItemIndex(PDO $pdo): void {
    $isCanonical=assertCompatibleStockCountResultItemIndex($pdo);
    $pdo->exec("CREATE TABLE IF NOT EXISTS stock_opname_schema_ownership (
        component_type VARCHAR(20) NOT NULL, table_name VARCHAR(64) NOT NULL,
        component_name VARCHAR(64) NOT NULL, prior_definition LONGTEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY(component_type,table_name,component_name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    ensureTableColumn($pdo,'stock_opname_schema_ownership','prior_definition','LONGTEXT NULL AFTER component_name');
    $pdo->prepare("INSERT IGNORE INTO stock_opname_schema_ownership(component_type,table_name,component_name,prior_definition) VALUES('index','stock_count_result_items','uq_stock_count_result_item',?)")
        ->execute([$isCanonical?'0:result_id,item_id:0':null]);
    if(!$isCanonical)$pdo->exec("ALTER TABLE stock_count_result_items ADD UNIQUE KEY uq_stock_count_result_item(result_id,item_id)");
}

function assertValidExistingStockOpnameSnapshotValues(PDO $pdo): void {
    if($pdo->query("SHOW TABLES LIKE 'stock_count_orders'")->fetch()){
        $columns=array_column($pdo->query("SHOW COLUMNS FROM stock_count_orders")->fetchAll(),'Field');
        if(in_array('include_zero_unused',$columns,true)){
            $invalid=(int)$pdo->query("SELECT COUNT(*) FROM stock_count_orders WHERE include_zero_unused IS NOT NULL AND include_zero_unused NOT IN (0,1)")->fetchColumn();
            if($invalid>0)throw new RuntimeException('Schema Stok Opname memiliki nilai snapshot di luar domain');
        }
    }
    if(!$pdo->query("SHOW TABLES LIKE 'stock_count_result_items'")->fetch())return;
    $columns=array_column($pdo->query("SHOW COLUMNS FROM stock_count_result_items")->fetchAll(),'Field');
    $predicates=[];
    foreach(['system_version','movement_in','movement_out'] as $column){
        if(in_array($column,$columns,true))$predicates[]=$column.'<0';
    }
    if(in_array('is_manual',$columns,true))$predicates[]='(is_manual IS NOT NULL AND is_manual NOT IN (0,1))';
    if($predicates&&(int)$pdo->query('SELECT COUNT(*) FROM stock_count_result_items WHERE '.implode(' OR ',$predicates))->fetchColumn()>0){
        throw new RuntimeException('Schema Stok Opname memiliki nilai snapshot di luar domain');
    }
}

function assertNoDuplicateStockCountResultItems(PDO $pdo): void {
    if(!$pdo->query("SHOW TABLES LIKE 'stock_count_result_items'")->fetch())return;
    $duplicates=(int)$pdo->query("SELECT COUNT(*) FROM (SELECT result_id,item_id FROM stock_count_result_items GROUP BY result_id,item_id HAVING COUNT(*)>1) duplicate_items")->fetchColumn();
    if($duplicates>0)throw new RuntimeException('Data Stok Opname memiliki item hasil duplikat');
}

function ensureCustomerPaymentTermSchema(PDO $pdo): void {
    if (!$pdo->query("SHOW COLUMNS FROM customers WHERE Field = 'payment_term_days'")->fetch()) {
        $pdo->exec('ALTER TABLE customers ADD payment_term_days SMALLINT UNSIGNED DEFAULT NULL');
    }
}

function ensureApiSupportTables(PDO $pdo): void {
    require_once __DIR__ . '/customer-import.php';
    ensureCustomerImportSchema($pdo);
    $customerColumns = array_column($pdo->query("SHOW COLUMNS FROM customers")->fetchAll(), 'Field');
    if (!in_array('account_type', $customerColumns, true)) $pdo->exec("ALTER TABLE customers ADD account_type ENUM('Pribadi','Perusahaan') NOT NULL DEFAULT 'Pribadi' AFTER name");
    if (!in_array('company_name', $customerColumns, true)) $pdo->exec("ALTER TABLE customers ADD company_name VARCHAR(150) NOT NULL DEFAULT '' AFTER name");
    if (!in_array('primary_contact_id', $customerColumns, true)) $pdo->exec("ALTER TABLE customers ADD primary_contact_id VARCHAR(64) NULL AFTER address");
    if (!in_array('billing_contact_id', $customerColumns, true)) $pdo->exec("ALTER TABLE customers ADD billing_contact_id VARCHAR(64) NULL AFTER primary_contact_id");
    $pdo->exec("CREATE TABLE IF NOT EXISTS customer_people (
        id VARCHAR(64) PRIMARY KEY, customer_id VARCHAR(20) NOT NULL, name VARCHAR(150) NOT NULL,
        phone VARCHAR(30) NOT NULL DEFAULT '', email VARCHAR(150) NOT NULL DEFAULT '',
        relationship_label VARCHAR(80) NOT NULL DEFAULT '', is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        KEY idx_customer_people_customer(customer_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $pdo->exec("CREATE TABLE IF NOT EXISTS customer_person_roles (
        person_id VARCHAR(64) NOT NULL,
        role_code ENUM('Owner','PIC','Supir','Keuangan','Pengelola Kendaraan') NOT NULL,
        PRIMARY KEY(person_id,role_code)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $pdo->exec("CREATE TABLE IF NOT EXISTS vehicle_people (
        vehicle_id VARCHAR(20) NOT NULL, person_id VARCHAR(64) NOT NULL,
        assignment_role ENUM('Owner','Supir') NOT NULL,
        is_primary TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY(vehicle_id,person_id,assignment_role),
        KEY idx_vehicle_people_person(person_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $pdo->exec("CREATE TABLE IF NOT EXISTS customer_master_audit_logs (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, entity_type VARCHAR(30) NOT NULL,
        entity_id VARCHAR(64) NOT NULL, action_type VARCHAR(30) NOT NULL,
        before_json LONGTEXT NULL, after_json LONGTEXT NULL,
        user_id VARCHAR(64) NULL, user_name VARCHAR(150) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        KEY idx_customer_master_audit(entity_type,entity_id,created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $branchColumns = array_column($pdo->query("SHOW COLUMNS FROM branches")->fetchAll(), 'Field');
    if (!in_array('review_url', $branchColumns, true)) $pdo->exec("ALTER TABLE branches ADD review_url VARCHAR(500) NULL AFTER phone");
    $vehicleColumns = array_column($pdo->query("SHOW COLUMNS FROM vehicles")->fetchAll(), 'Field');
    if (!in_array('brand_id', $vehicleColumns, true)) $pdo->exec("ALTER TABLE vehicles ADD brand_id VARCHAR(64) NULL AFTER model");
    if (!in_array('model_id', $vehicleColumns, true)) $pdo->exec("ALTER TABLE vehicles ADD model_id VARCHAR(64) NULL AFTER brand_id");
    if (!in_array('generation_id', $vehicleColumns, true)) $pdo->exec("ALTER TABLE vehicles ADD generation_id VARCHAR(64) NULL AFTER model_id");
    if (!in_array('generation_name', $vehicleColumns, true)) $pdo->exec("ALTER TABLE vehicles ADD generation_name VARCHAR(100) NOT NULL DEFAULT '' AFTER generation_id");
    if (!in_array('engine_cc', $vehicleColumns, true)) $pdo->exec("ALTER TABLE vehicles ADD engine_cc SMALLINT UNSIGNED NULL AFTER generation_name");
    $pdo->exec("CREATE TABLE IF NOT EXISTS vehicle_generations (
        id VARCHAR(64) PRIMARY KEY, model_id VARCHAR(64) NOT NULL, name VARCHAR(100) NOT NULL,
        aliases VARCHAR(500) NOT NULL DEFAULT '', year_from SMALLINT UNSIGNED NULL,
        year_to SMALLINT UNSIGNED NULL, is_active TINYINT(1) NOT NULL DEFAULT 1,
        sort_order INT NOT NULL DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_vehicle_generation(model_id,name), KEY idx_generation_model(model_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->exec("CREATE TABLE IF NOT EXISTS vehicle_generation_engines (
        generation_id VARCHAR(64) NOT NULL, engine_cc SMALLINT UNSIGNED NOT NULL,
        PRIMARY KEY(generation_id,engine_cc)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $workOrderColumns = array_column($pdo->query("SHOW COLUMNS FROM work_orders")->fetchAll(), 'Field');
    $continuationAuditColumns = ['continued_at', 'continued_by', 'continued_by_name', 'continued_branch_id'];
    $needsContinuationBackfill = count(array_intersect($continuationAuditColumns, $workOrderColumns)) !== count($continuationAuditColumns);
    if (!in_array('transaction_time', $workOrderColumns, true)) {
        $pdo->exec("ALTER TABLE work_orders ADD transaction_time TIME NOT NULL DEFAULT '00:00:00' AFTER date");
        $pdo->exec("UPDATE work_orders SET transaction_time=TIME(created_at) WHERE transaction_time='00:00:00' AND created_at IS NOT NULL");
    }
    if (!in_array('created_by', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD created_by VARCHAR(64) NULL AFTER branch_id");
    if (!in_array('created_by_name', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD created_by_name VARCHAR(150) NULL AFTER created_by");
    if (!in_array('technician_id', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD technician_id VARCHAR(64) NULL AFTER created_by_name");
    if (!in_array('technician_name', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD technician_name VARCHAR(150) NULL AFTER technician_id");
    if (!in_array('complaint_comment', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD complaint_comment TEXT NULL AFTER description");
    if (!in_array('quotation_note', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD quotation_note TEXT NULL AFTER complaint_comment");
    if (!in_array('estimated_duration_minutes', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD estimated_duration_minutes SMALLINT UNSIGNED NULL AFTER estimate_total");
    if (!in_array('work_started_at', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD work_started_at DATETIME NULL AFTER estimated_duration_minutes");
    if (!in_array('estimated_completion_at', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD estimated_completion_at DATETIME NULL AFTER work_started_at");
    $pdo->exec("CREATE TABLE IF NOT EXISTS work_order_technicians (
        wo_id VARCHAR(64) NOT NULL,
        user_id VARCHAR(64) NOT NULL,
        user_name VARCHAR(150) NOT NULL,
        assignment_role ENUM('primary','assistant') NOT NULL DEFAULT 'assistant',
        sort_order INT NOT NULL DEFAULT 0,
        PRIMARY KEY (wo_id,user_id),
        KEY idx_work_order_technicians_user (user_id),
        KEY idx_work_order_technicians_role (wo_id,assignment_role,sort_order)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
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
    if (!in_array('continued_at', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD continued_at DATETIME NULL AFTER continued_to_branch_name");
    if (!in_array('continued_by', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD continued_by VARCHAR(64) NULL AFTER continued_at");
    if (!in_array('continued_by_name', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD continued_by_name VARCHAR(150) NULL AFTER continued_by");
    if (!in_array('continued_branch_id', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD continued_branch_id VARCHAR(20) NULL AFTER continued_by_name");
    if (!in_array('approved_services_json', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD approved_services_json LONGTEXT NULL AFTER approved_at");
    if (!in_array('driver_contact_id', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD driver_contact_id VARCHAR(64) NULL AFTER vehicle_info");
    if (!in_array('driver_name', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD driver_name VARCHAR(150) NULL AFTER driver_contact_id");
    if (!in_array('driver_phone', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD driver_phone VARCHAR(30) NULL AFTER driver_name");
    if (!in_array('approval_contact_id', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD approval_contact_id VARCHAR(64) NULL AFTER driver_phone");
    if (!in_array('approval_contact_name', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD approval_contact_name VARCHAR(150) NULL AFTER approval_contact_id");
    if (!in_array('approval_contact_phone', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD approval_contact_phone VARCHAR(30) NULL AFTER approval_contact_name");
    if (!in_array('billing_contact_id', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD billing_contact_id VARCHAR(64) NULL AFTER approval_contact_phone");
    if (!in_array('billing_contact_name', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD billing_contact_name VARCHAR(150) NULL AFTER billing_contact_id");
    if (!in_array('billing_contact_phone', $workOrderColumns, true)) $pdo->exec("ALTER TABLE work_orders ADD billing_contact_phone VARCHAR(30) NULL AFTER billing_contact_name");
    $workOrderUpdatedAtColumn = $pdo->query("SHOW COLUMNS FROM work_orders LIKE 'updated_at'")->fetch();
    if (!$workOrderUpdatedAtColumn || stripos((string)$workOrderUpdatedAtColumn['Type'], 'timestamp(6)') === false) {
        $pdo->exec("ALTER TABLE work_orders MODIFY COLUMN updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)");
    }
    $statusColumn = $pdo->query("SHOW COLUMNS FROM work_orders LIKE 'status'")->fetch();
    if ($statusColumn && (
        stripos((string)$statusColumn['Type'], "'Register'") === false
        || stripos((string)$statusColumn['Type'], "'Proses'") === false
        || stripos((string)$statusColumn['Type'], "'Selesai'") === false
        || stripos((string)$statusColumn['Type'], "'Closed'") === false
        || stripos((string)$statusColumn['Type'], "'Pengecekan'") !== false
        || stripos((string)$statusColumn['Type'], "'Pending'") !== false
        || stripos((string)$statusColumn['Type'], "'Invoiced'") !== false
        || stripos((string)$statusColumn['Type'], "'Dibayar'") !== false
        || stripos((string)$statusColumn['Type'], "'Batal'") !== false
    )) {
        // Tahap pertama tetap menerima nilai status lama agar migrasi tidak
        // mengosongkan enum sebelum seluruh nilai lama dikonversi.
        $pdo->exec("ALTER TABLE work_orders MODIFY COLUMN status ENUM('Register','Pengecekan','Pending','Proses','Selesai','Dibayar','Invoiced','Batal','Closed') DEFAULT 'Register'");
        $pdo->exec("UPDATE work_orders SET status='Register' WHERE status IN ('Pengecekan','Pending')");
        $pdo->exec("UPDATE work_orders SET status='Selesai' WHERE status IN ('Dibayar','Invoiced')");
        $pdo->exec("UPDATE work_orders SET status='Closed' WHERE status='Batal'");
        $pdo->exec("ALTER TABLE work_orders MODIFY COLUMN status ENUM('Register','Proses','Selesai','Closed') DEFAULT 'Register'");
    }
    $pdo->exec("CREATE TABLE IF NOT EXISTS app_schema_migrations (
        migration_key VARCHAR(100) PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $customerAccountMigrationKey = 'customer_accounts_and_people_20260818_v1';
    $customerAccountMigrationCheck = $pdo->prepare('SELECT COUNT(*) FROM app_schema_migrations WHERE migration_key=?');
    $customerAccountMigrationCheck->execute([$customerAccountMigrationKey]);
    if ((int)$customerAccountMigrationCheck->fetchColumn() === 0) {
        $pdo->beginTransaction();
        try {
            $insertPerson = $pdo->prepare("INSERT INTO customer_people(id,customer_id,name,phone,email,relationship_label,is_active) VALUES(?,?,?,?,?,'Pemilik akun',1)");
            $insertRole = $pdo->prepare("INSERT IGNORE INTO customer_person_roles(person_id,role_code) VALUES(?,?)");
            $setPrimary = $pdo->prepare("UPDATE customers SET primary_contact_id=?,billing_contact_id=? WHERE id=?");
            $assignOwnedVehicles = $pdo->prepare("INSERT IGNORE INTO vehicle_people(vehicle_id,person_id,assignment_role,is_primary) SELECT id,?,'Owner',1 FROM vehicles WHERE customer_id=?");
            foreach ($pdo->query("SELECT id,name,phone,email FROM customers WHERE primary_contact_id IS NULL OR primary_contact_id='' FOR UPDATE")->fetchAll() as $customerRow) {
                $personId = 'CP-' . strtoupper(substr(hash('sha256', (string)$customerRow['id']), 0, 24));
                $insertPerson->execute([$personId,$customerRow['id'],$customerRow['name'],$customerRow['phone'] ?? '',$customerRow['email'] ?? '']);
                foreach (['Owner','PIC','Keuangan'] as $roleCode) $insertRole->execute([$personId,$roleCode]);
                $setPrimary->execute([$personId,$personId,$customerRow['id']]);
                $assignOwnedVehicles->execute([$personId,$customerRow['id']]);
            }
            $pdo->prepare('INSERT INTO app_schema_migrations(migration_key) VALUES(?)')->execute([$customerAccountMigrationKey]);
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
    }
    ensureTableColumn($pdo,'work_orders','cancel_reason','TEXT NULL');
    $lostSalesMigrationKey = 'legacy_floating_work_orders_to_lost_sales_20260810_v1';
    $lostSalesMigrationCheck = $pdo->prepare('SELECT COUNT(*) FROM app_schema_migrations WHERE migration_key=?');
    $lostSalesMigrationCheck->execute([$lostSalesMigrationKey]);
    if ((int)$lostSalesMigrationCheck->fetchColumn() === 0) {
        $pdo->beginTransaction();
        try {
            // Data sebelum hari migrasi yang belum selesai dan belum memiliki
            // faktur adalah prospek/transaksi mengambang, termasuk Register.
            $pdo->exec("
                UPDATE work_orders
                SET status='Closed',
                    cancel_reason=COALESCE(NULLIF(cancel_reason,''), 'Migrasi data lama: transaksi tidak dilanjutkan'),
                    notes=CONCAT_WS(CHAR(10), NULLIF(notes,''), '[MIGRASI] Data lama mengambang diubah menjadi Lost Sales')
                WHERE date < CURRENT_DATE
                  AND status IN ('Register','Proses')
                  AND (invoice_id IS NULL OR invoice_id='')
                  AND (invoice_number IS NULL OR invoice_number='')
            ");
            $pdo->prepare('INSERT INTO app_schema_migrations(migration_key) VALUES(?)')->execute([$lostSalesMigrationKey]);
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
    }
    if ($needsContinuationBackfill) {
        try {
            $pdo->exec("
                UPDATE work_orders source_wo
                JOIN work_orders target_wo
                  ON CONVERT(target_wo.id USING utf8mb4) COLLATE utf8mb4_unicode_ci
                   = CONVERT(source_wo.continued_to_wo_id USING utf8mb4) COLLATE utf8mb4_unicode_ci
                SET source_wo.continued_at = COALESCE(source_wo.continued_at, target_wo.created_at),
                    source_wo.continued_by = COALESCE(source_wo.continued_by, target_wo.created_by),
                    source_wo.continued_by_name = COALESCE(source_wo.continued_by_name, target_wo.created_by_name),
                    source_wo.continued_branch_id = COALESCE(source_wo.continued_branch_id, target_wo.branch_id)
                WHERE source_wo.continued_to_wo_id IS NOT NULL
            ");
        } catch (Throwable $e) {
            // Audit untuk WO baru tetap berjalan; kegagalan backfill data lama
            // tidak boleh membuat seluruh aplikasi gagal dibuka.
        }
    }
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS document_sequences (
            document_type ENUM('work_order','sales_invoice') NOT NULL,
            branch_id VARCHAR(20) NOT NULL,
            sequence_date DATE NOT NULL,
            last_sequence INT UNSIGNED NOT NULL DEFAULT 0,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (document_type, branch_id, sequence_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS goods_receipt_sequences (
            branch_id VARCHAR(20) NOT NULL,
            receipt_year SMALLINT UNSIGNED NOT NULL,
            last_number INT UNSIGNED NOT NULL DEFAULT 0,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (branch_id, receipt_year)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS branch_item_stocks (
            branch_id VARCHAR(20) NOT NULL,
            item_id VARCHAR(20) NOT NULL,
            stock INT NOT NULL DEFAULT 0,
            sellable_stock INT NOT NULL DEFAULT 0,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (branch_id, item_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS api_sessions (
            token_hash CHAR(64) NOT NULL PRIMARY KEY,
            user_id VARCHAR(20) NOT NULL,
            expires_at DATETIME NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_session_user (user_id),
            INDEX idx_session_expiry (expires_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $sessionColumns = array_column($pdo->query("SHOW COLUMNS FROM api_sessions")->fetchAll(), 'Field');
    if (!in_array('last_activity', $sessionColumns, true)) $pdo->exec("ALTER TABLE api_sessions ADD last_activity DATETIME NULL AFTER created_at");
    if (!in_array('ip_address', $sessionColumns, true)) $pdo->exec("ALTER TABLE api_sessions ADD ip_address VARCHAR(45) NOT NULL DEFAULT '' AFTER last_activity");
    if (!in_array('user_agent', $sessionColumns, true)) $pdo->exec("ALTER TABLE api_sessions ADD user_agent VARCHAR(255) NOT NULL DEFAULT '' AFTER ip_address");
    if (!in_array('device_hash', $sessionColumns, true)) $pdo->exec("ALTER TABLE api_sessions ADD device_hash CHAR(64) NOT NULL DEFAULT '' AFTER user_agent");
    if (!in_array('revoked_at', $sessionColumns, true)) $pdo->exec("ALTER TABLE api_sessions ADD revoked_at DATETIME NULL AFTER user_agent");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS user_login_rules (
            user_id VARCHAR(20) NOT NULL PRIMARY KEY,
            session_hours TINYINT UNSIGNED NOT NULL DEFAULT 8,
            schedule_mode ENUM('unrestricted','custom') NOT NULL DEFAULT 'unrestricted',
            schedule_json TEXT NULL,
            single_device TINYINT(1) NOT NULL DEFAULT 0,
            max_devices TINYINT UNSIGNED NOT NULL DEFAULT 2,
            auto_logout TINYINT(1) NOT NULL DEFAULT 1,
            idle_timeout_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 30,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $ruleColumns = array_column($pdo->query("SHOW COLUMNS FROM user_login_rules")->fetchAll(), 'Field');
    if (!in_array('max_devices', $ruleColumns, true)) {
        $pdo->exec("ALTER TABLE user_login_rules ADD max_devices TINYINT UNSIGNED NOT NULL DEFAULT 2 AFTER single_device");
        $pdo->exec("UPDATE user_login_rules SET max_devices = 1 WHERE single_device = 1");
    }
    if (!in_array('idle_timeout_minutes', $ruleColumns, true)) $pdo->exec("ALTER TABLE user_login_rules ADD idle_timeout_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 30 AFTER auto_logout");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS login_audit_logs (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id VARCHAR(20) NULL,
            username VARCHAR(100) NOT NULL,
            event_type ENUM('login_success','login_failed','logout','session_revoked','login_blocked') NOT NULL,
            ip_address VARCHAR(45) NOT NULL DEFAULT '',
            user_agent VARCHAR(255) NOT NULL DEFAULT '',
            notes VARCHAR(255) NOT NULL DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_login_user (user_id),
            INDEX idx_login_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS ai_config (
            id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
            encrypted_api_key TEXT NOT NULL,
            model VARCHAR(100) NOT NULL,
            is_active TINYINT(1) NOT NULL DEFAULT 1,
            updated_by VARCHAR(20) NULL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS user_branch_access (
            user_id VARCHAR(20) NOT NULL,
            branch_id VARCHAR(20) NOT NULL,
            PRIMARY KEY (user_id, branch_id),
            INDEX idx_user_branch (branch_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS warehouses (
            id VARCHAR(20) NOT NULL PRIMARY KEY,
            code VARCHAR(30) NOT NULL UNIQUE,
            name VARCHAR(100) NOT NULL,
            branch_id VARCHAR(20) NOT NULL,
            is_default TINYINT(1) NOT NULL DEFAULT 0,
            is_sellable TINYINT(1) NOT NULL DEFAULT 1,
            is_active TINYINT(1) NOT NULL DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_warehouse_branch (branch_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    ensureTableColumn($pdo,'warehouses','address','VARCHAR(255) NULL AFTER name');
    ensureTableColumn($pdo,'warehouses','is_system','TINYINT(1) NOT NULL DEFAULT 0 AFTER is_sellable');
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS warehouse_stocks (
            warehouse_id VARCHAR(20) NOT NULL,
            item_id VARCHAR(20) NOT NULL,
            quantity INT NOT NULL DEFAULT 0,
            reserved_quantity INT NOT NULL DEFAULT 0,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (warehouse_id, item_id),
            INDEX idx_stock_item (item_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    ensureTableColumn($pdo,'warehouse_stocks','stock_version','BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER reserved_quantity');
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS stock_movements (
            id VARCHAR(30) NOT NULL PRIMARY KEY,
            movement_sequence BIGINT UNSIGNED NOT NULL AUTO_INCREMENT UNIQUE,
            item_id VARCHAR(20) NOT NULL,
            source_warehouse_id VARCHAR(20) NULL,
            destination_warehouse_id VARCHAR(20) NULL,
            quantity INT NOT NULL,
            movement_type ENUM('transfer','adjustment','receipt','sale') NOT NULL DEFAULT 'transfer',
            notes VARCHAR(255) NOT NULL DEFAULT '',
            created_by VARCHAR(20) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_movement_item (item_id),
            INDEX idx_movement_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    // VARCHAR keeps the journal extensible (send/receive/reversal) and avoids
    // silently coercing new movement types to an empty MySQL ENUM value.
    $movementTypeColumn=$pdo->query("SHOW COLUMNS FROM stock_movements LIKE 'movement_type'")->fetch();
    if($movementTypeColumn&&str_starts_with(strtolower((string)$movementTypeColumn['Type']),'enum('))$pdo->exec("ALTER TABLE stock_movements MODIFY movement_type VARCHAR(30) NOT NULL DEFAULT 'transfer'");
    ensureTableColumn($pdo,'stock_movements','reference_type','VARCHAR(40) NULL AFTER movement_type');
    ensureTableColumn($pdo,'stock_movements','reference_id','VARCHAR(64) NULL AFTER reference_type');
    ensureTableColumn($pdo,'stock_movements','reference_number','VARCHAR(60) NULL AFTER reference_id');
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS inventory_operation_locks (
            lock_key VARCHAR(30) NOT NULL PRIMARY KEY,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $pdo->exec("INSERT IGNORE INTO inventory_operation_locks(lock_key) VALUES('global')");
    $ledgerV2Migration='stock_movement_ledger_v2_20260821';
    $ledgerV2Check=$pdo->prepare("SELECT COUNT(*) FROM app_schema_migrations WHERE migration_key=?");
    $ledgerV2Check->execute([$ledgerV2Migration]);
    if(!(int)$ledgerV2Check->fetchColumn()){
        try{
            $movementColumns=array_column($pdo->query("SHOW COLUMNS FROM stock_movements")->fetchAll(),'Field');
            if(!in_array('movement_sequence',$movementColumns,true)){
                $pdo->exec("ALTER TABLE stock_movements ADD COLUMN movement_sequence BIGINT UNSIGNED NULL AFTER id");
            }
            ensureTableColumn($pdo,'stock_movements','occurred_at','DATETIME NULL AFTER notes');
            ensureTableColumn($pdo,'stock_movements','unit_cost','DECIMAL(15,2) NULL AFTER quantity');
            ensureTableColumn($pdo,'stock_movements','reversal_of_id','VARCHAR(30) NULL AFTER reference_number');
            ensureTableColumn($pdo,'stock_movements','correction_group_id','VARCHAR(64) NULL AFTER reversal_of_id');
            ensureTableColumn($pdo,'stock_movements','idempotency_key','VARCHAR(160) NULL AFTER correction_group_id');
            $movementSequenceColumn=$pdo->query("SHOW COLUMNS FROM stock_movements LIKE 'movement_sequence'")->fetch();
            $sequenceNeedsUpgrade=$movementSequenceColumn&&!str_contains(strtolower((string)($movementSequenceColumn['Extra']??'')),'auto_increment');
            $pdo->beginTransaction();
            try{
                lockInventoryMutation($pdo);
                if($sequenceNeedsUpgrade){
                    $pdo->exec("SET @drac_movement_sequence := (SELECT COALESCE(MAX(movement_sequence),0) FROM stock_movements)");
                    $pdo->exec("UPDATE stock_movements SET movement_sequence=(@drac_movement_sequence:=@drac_movement_sequence+1) WHERE movement_sequence IS NULL ORDER BY created_at,id");
                }
                $pdo->exec("UPDATE stock_movements SET occurred_at=created_at WHERE occurred_at IS NULL");
                $pdo->commit();
            }catch(Throwable $error){if($pdo->inTransaction())$pdo->rollBack();throw $error;}
            if($sequenceNeedsUpgrade){
                $sequenceIndex=$pdo->query("SHOW INDEX FROM stock_movements WHERE Key_name='uq_stock_movement_sequence'")->fetch();
                $pdo->exec("ALTER TABLE stock_movements MODIFY movement_sequence BIGINT UNSIGNED NOT NULL AUTO_INCREMENT".($sequenceIndex?'':", ADD UNIQUE KEY uq_stock_movement_sequence(movement_sequence)"));
            }
            $indexRows=$pdo->query("SHOW INDEX FROM stock_movements")->fetchAll();
            $indexNames=array_column($indexRows,'Key_name');
            if(!in_array('uq_stock_movement_idempotency',$indexNames,true))$pdo->exec("ALTER TABLE stock_movements ADD UNIQUE KEY uq_stock_movement_idempotency(idempotency_key)");
            if(!in_array('idx_stock_movement_occurred',$indexNames,true))$pdo->exec("ALTER TABLE stock_movements ADD INDEX idx_stock_movement_occurred(occurred_at,movement_sequence)");
            if(!in_array('idx_stock_movement_reference',$indexNames,true))$pdo->exec("ALTER TABLE stock_movements ADD INDEX idx_stock_movement_reference(reference_type,reference_id,item_id)");
            $pdo->prepare("INSERT INTO app_schema_migrations(migration_key) VALUES(?)")->execute([$ledgerV2Migration]);
        }catch(Throwable $e){throw $e;}
    }
    ensureTableColumn($pdo,'stock_movements','is_voided','TINYINT(1) NOT NULL DEFAULT 0 AFTER idempotency_key');
    ensureTableColumn($pdo,'stock_movements','voided_at','DATETIME NULL AFTER is_voided');
    ensureTableColumn($pdo,'stock_movements','voided_by','VARCHAR(20) NULL AFTER voided_at');
    ensureTableColumn($pdo,'stock_movements','void_reason','VARCHAR(255) NULL AFTER voided_by');
    ensureTableColumn($pdo,'stock_movements','verified_at','DATETIME NULL AFTER void_reason');
    ensureTableColumn($pdo,'stock_movements','verified_by','VARCHAR(20) NULL AFTER verified_at');
    ensureTableColumn($pdo,'stock_movements','verification_note','VARCHAR(255) NULL AFTER verified_by');
    $voidIndex=$pdo->query("SHOW INDEX FROM stock_movements WHERE Key_name='idx_stock_movements_active'")->fetch();
    if(!$voidIndex)$pdo->exec("CREATE INDEX idx_stock_movements_active ON stock_movements(is_voided,reference_type,reference_id)");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS transaction_activity_logs (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            entity_type VARCHAR(40) NOT NULL,
            entity_id VARCHAR(64) NOT NULL,
            entity_number VARCHAR(80) NULL,
            action_type VARCHAR(20) NOT NULL,
            reason VARCHAR(255) NULL,
            snapshot_json LONGTEXT NULL,
            user_id VARCHAR(20) NULL,
            user_name VARCHAR(150) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_transaction_activity_entity (entity_type,entity_id,created_at),
            INDEX idx_transaction_activity_action (action_type,created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS stock_adjustments (
            id VARCHAR(30) NOT NULL PRIMARY KEY,
            adjustment_number VARCHAR(40) NOT NULL UNIQUE,
            adjustment_type VARCHAR(30) NOT NULL DEFAULT 'opening_balance',
            adjustment_date DATE NOT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'Draft',
            batch_key VARCHAR(64) NULL UNIQUE,
            notes VARCHAR(255) NOT NULL DEFAULT '',
            created_by VARCHAR(20) NULL,
            posted_by VARCHAR(20) NULL,
            cancelled_by VARCHAR(20) NULL,
            cancellation_reason VARCHAR(255) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            posted_at DATETIME NULL,
            cancelled_at DATETIME NULL,
            INDEX idx_stock_adjustment_date (adjustment_date),
            INDEX idx_stock_adjustment_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS stock_adjustment_items (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            adjustment_id VARCHAR(30) NOT NULL,
            item_id VARCHAR(20) NOT NULL,
            warehouse_id VARCHAR(20) NOT NULL,
            item_code VARCHAR(80) NOT NULL,
            item_name VARCHAR(255) NOT NULL,
            unit VARCHAR(30) NOT NULL DEFAULT '',
            quantity INT NOT NULL,
            INDEX idx_stock_adjustment_item_parent (adjustment_id),
            INDEX idx_stock_adjustment_item_item (item_id),
            INDEX idx_stock_adjustment_item_warehouse (warehouse_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    ensureTableColumn($pdo,'stock_adjustment_items','unit_cost','DECIMAL(16,4) NOT NULL DEFAULT 0');
    ensureTableColumn($pdo,'stock_adjustment_items','target_quantity','INT NULL');
    ensureTableColumn($pdo,'stock_adjustment_items','stock_before','INT NULL');
    ensureTableColumn($pdo,'stock_adjustment_items','line_notes',"VARCHAR(1000) NOT NULL DEFAULT ''");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS stock_adjustment_maintenance_logs (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            adjustment_id VARCHAR(30) NOT NULL,
            adjustment_number VARCHAR(40) NOT NULL,
            previous_status VARCHAR(20) NOT NULL,
            reason VARCHAR(255) NOT NULL,
            snapshot_json LONGTEXT NULL,
            deleted_by VARCHAR(20) NULL,
            deleted_by_name VARCHAR(120) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_adjustment_maintenance_number (adjustment_number),
            INDEX idx_adjustment_maintenance_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS inventory_import_batches (
            batch_key VARCHAR(100) NOT NULL PRIMARY KEY,
            payload_sha256 CHAR(64) NOT NULL,
            status VARCHAR(20) NOT NULL,
            import_type VARCHAR(30) NOT NULL,
            effective_date DATE NOT NULL,
            row_count INT UNSIGNED NOT NULL DEFAULT 0,
            created_by VARCHAR(20) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            completed_at DATETIME NULL,
            detail_json LONGTEXT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    assertCompatibleStockCountResultItemIndex($pdo);
    assertNoDuplicateStockCountResultItems($pdo);
    assertValidExistingStockOpnameSnapshotValues($pdo);
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS stock_count_orders (
            id VARCHAR(30) NOT NULL PRIMARY KEY,
            order_number VARCHAR(40) NOT NULL UNIQUE,
            order_date DATE NOT NULL,
            start_date DATE NOT NULL,
            end_date DATE NOT NULL,
            warehouse_id VARCHAR(20) NOT NULL,
            branch_id VARCHAR(20) NOT NULL,
            category_id VARCHAR(20) NULL,
            include_zero_unused TINYINT(1) NOT NULL DEFAULT 1,
            assigned_user_id VARCHAR(20) NOT NULL,
            assigned_user_name VARCHAR(120) NOT NULL,
            status VARCHAR(30) NOT NULL DEFAULT 'Menunggu Eksekusi',
            notes VARCHAR(255) NOT NULL DEFAULT '',
            created_by VARCHAR(20) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            completed_at DATETIME NULL,
            INDEX idx_stock_count_order_date (start_date),
            INDEX idx_stock_count_order_status (status),
            INDEX idx_stock_count_order_warehouse (warehouse_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS stock_count_results (
            id VARCHAR(30) NOT NULL PRIMARY KEY,
            result_number VARCHAR(40) NOT NULL UNIQUE,
            order_id VARCHAR(30) NOT NULL UNIQUE,
            result_date DATE NOT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'Draft',
            adjustment_id VARCHAR(30) NULL UNIQUE,
            adjustment_number VARCHAR(40) NULL,
            notes VARCHAR(255) NOT NULL DEFAULT '',
            created_by VARCHAR(20) NULL,
            posted_by VARCHAR(20) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            posted_at DATETIME NULL,
            INDEX idx_stock_count_result_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS stock_count_result_items (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            result_id VARCHAR(30) NOT NULL,
            item_id VARCHAR(20) NOT NULL,
            item_code VARCHAR(80) NOT NULL,
            item_name VARCHAR(255) NOT NULL,
            category_name VARCHAR(120) NOT NULL DEFAULT '',
            unit VARCHAR(30) NOT NULL DEFAULT '',
            system_quantity INT NOT NULL DEFAULT 0,
            system_version BIGINT UNSIGNED NOT NULL DEFAULT 0,
            movement_in BIGINT UNSIGNED NOT NULL DEFAULT 0,
            movement_out BIGINT UNSIGNED NOT NULL DEFAULT 0,
            is_manual TINYINT(1) NOT NULL DEFAULT 0,
            added_by VARCHAR(20) NULL,
            added_at DATETIME NULL,
            count_1 INT NULL,
            count_2 INT NULL,
            final_quantity INT NULL,
            variance INT NULL,
            INDEX idx_stock_count_result_parent (result_id),
            INDEX idx_stock_count_result_item (item_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $stockCountOrderColumns = array_column($pdo->query("SHOW COLUMNS FROM stock_count_orders")->fetchAll(), 'Field');
    if (!in_array('entry_mode', $stockCountOrderColumns, true)) $pdo->exec("ALTER TABLE stock_count_orders ADD entry_mode VARCHAR(20) NOT NULL DEFAULT 'legacy'");
    if (!in_array('revision', $stockCountOrderColumns, true)) $pdo->exec("ALTER TABLE stock_count_orders ADD revision INT UNSIGNED NOT NULL DEFAULT 0");
    $pdo->exec("CREATE TABLE IF NOT EXISTS stock_opname_audit (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, order_id VARCHAR(30) NOT NULL,
        order_number VARCHAR(40) NOT NULL, actor_id VARCHAR(20) NOT NULL,
        action VARCHAR(20) NOT NULL, snapshot LONGTEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, INDEX idx_opname_audit_order(order_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    ensureOwnedStockOpnameColumn($pdo,'stock_count_orders','end_date','DATE NULL AFTER start_date');
    $pdo->exec("UPDATE stock_count_orders o LEFT JOIN stock_count_results r ON r.order_id=o.id SET o.end_date=COALESCE(r.result_date,o.start_date) WHERE o.end_date IS NULL");
    $stockCountEndDateColumn = $pdo->query("SHOW COLUMNS FROM stock_count_orders LIKE 'end_date'")->fetch();
    if ($stockCountEndDateColumn && $stockCountEndDateColumn['Null'] === 'YES') $pdo->exec("ALTER TABLE stock_count_orders MODIFY end_date DATE NOT NULL");
    ensureOwnedStockOpnameColumn($pdo,'stock_count_orders','include_zero_unused','TINYINT(1) NOT NULL DEFAULT 1 AFTER category_id');
    if((int)$pdo->query("SELECT COUNT(*) FROM stock_count_orders WHERE include_zero_unused NOT IN (0,1)")->fetchColumn()>0)throw new RuntimeException('Schema Stok Opname memiliki nilai snapshot di luar domain');
    $pdo->exec("UPDATE stock_count_orders SET include_zero_unused=1 WHERE include_zero_unused IS NULL");
    $pdo->exec("ALTER TABLE stock_count_orders MODIFY include_zero_unused TINYINT(1) NOT NULL DEFAULT 1");
    $stockCountItemColumns = array_column($pdo->query("SHOW COLUMNS FROM stock_count_result_items")->fetchAll(), 'Field');
    ensureOwnedStockOpnameColumn($pdo,'stock_count_result_items','system_version','BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER system_quantity');
    ensureOwnedStockOpnameColumn($pdo,'stock_count_result_items','movement_in','BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER system_version');
    ensureOwnedStockOpnameColumn($pdo,'stock_count_result_items','movement_out','BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER movement_in');
    ensureOwnedStockOpnameColumn($pdo,'stock_count_result_items','is_manual','TINYINT(1) NOT NULL DEFAULT 0 AFTER movement_out');
    ensureOwnedStockOpnameColumn($pdo,'stock_count_result_items','added_by','VARCHAR(20) NULL AFTER is_manual');
    ensureOwnedStockOpnameColumn($pdo,'stock_count_result_items','added_at','DATETIME NULL AFTER added_by');
    $invalidSnapshotValues=(int)$pdo->query("SELECT COUNT(*) FROM stock_count_result_items WHERE system_version<0 OR movement_in<0 OR movement_out<0 OR is_manual NOT IN (0,1)")->fetchColumn();
    if($invalidSnapshotValues>0)throw new RuntimeException('Schema Stok Opname memiliki nilai snapshot di luar domain');
    $pdo->exec("UPDATE stock_count_result_items SET system_version=0 WHERE system_version IS NULL");
    $pdo->exec("UPDATE stock_count_result_items SET movement_in=0 WHERE movement_in IS NULL");
    $pdo->exec("UPDATE stock_count_result_items SET movement_out=0 WHERE movement_out IS NULL");
    $pdo->exec("UPDATE stock_count_result_items SET is_manual=0 WHERE is_manual IS NULL");
    $pdo->exec("ALTER TABLE stock_count_result_items MODIFY system_version BIGINT UNSIGNED NOT NULL DEFAULT 0");
    $pdo->exec("ALTER TABLE stock_count_result_items MODIFY movement_in BIGINT UNSIGNED NOT NULL DEFAULT 0");
    $pdo->exec("ALTER TABLE stock_count_result_items MODIFY movement_out BIGINT UNSIGNED NOT NULL DEFAULT 0");
    $pdo->exec("ALTER TABLE stock_count_result_items MODIFY is_manual TINYINT(1) NOT NULL DEFAULT 0");
    $pdo->exec("ALTER TABLE stock_count_result_items MODIFY added_by VARCHAR(20) NULL");
    // Preserve adopted fractional seconds; rollback restores the original type.
    $addedAtPrecision=(int)$pdo->query("SELECT DATETIME_PRECISION FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stock_count_result_items' AND COLUMN_NAME='added_at'")->fetchColumn();
    $pdo->exec('ALTER TABLE stock_count_result_items MODIFY added_at DATETIME('.$addedAtPrecision.') NULL');
    ensureCanonicalStockCountResultItemIndex($pdo);
    $pdo->exec("CREATE TABLE IF NOT EXISTS cash_accounts (
        id VARCHAR(64) PRIMARY KEY, code VARCHAR(30) NOT NULL UNIQUE, name VARCHAR(120) NOT NULL,
        account_type ENUM('cash','bank','qris') NOT NULL, branch_id VARCHAR(20) NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 1, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_cash_account_branch (branch_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->exec("CREATE TABLE IF NOT EXISTS chart_of_accounts (
        id VARCHAR(64) PRIMARY KEY, code VARCHAR(30) NOT NULL UNIQUE, name VARCHAR(120) NOT NULL,
        account_type ENUM('Asset','Liability','Equity','Revenue','Expense') NOT NULL,
        parent_id VARCHAR(64) NULL, normal_balance ENUM('Debit','Credit') NOT NULL DEFAULT 'Debit',
        is_active TINYINT(1) NOT NULL DEFAULT 1, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_coa_parent (parent_id), INDEX idx_coa_type (account_type)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $coaColumns = array_column($pdo->query("SHOW COLUMNS FROM chart_of_accounts")->fetchAll(), 'Field');
    if (!in_array('detail_type', $coaColumns, true)) $pdo->exec("ALTER TABLE chart_of_accounts ADD detail_type VARCHAR(60) NOT NULL DEFAULT ''");
    if (!in_array('notes', $coaColumns, true)) $pdo->exec("ALTER TABLE chart_of_accounts ADD notes TEXT NULL");
    if (!in_array('revision', $coaColumns, true)) $pdo->exec("ALTER TABLE chart_of_accounts ADD revision INT UNSIGNED NOT NULL DEFAULT 0");
    $pdo->exec("CREATE TABLE IF NOT EXISTS branch_account_settings (
        branch_id VARCHAR(20) PRIMARY KEY, cash_account_id VARCHAR(64) NULL,
        bank_account_id VARCHAR(64) NULL, qris_account_id VARCHAR(64) NULL,
        deposit_destination_account_id VARCHAR(64) NULL, receivable_coa_id VARCHAR(64) NULL,
        service_revenue_coa_id VARCHAR(64) NULL, goods_revenue_coa_id VARCHAR(64) NULL,
        inventory_coa_id VARCHAR(64) NULL, inventory_usage_coa_id VARCHAR(64) NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    ensureTableColumn($pdo,'branch_account_settings','inventory_usage_coa_id','VARCHAR(64) NULL AFTER inventory_coa_id');
    $cashColumns = array_column($pdo->query("SHOW COLUMNS FROM cash_accounts")->fetchAll(), 'Field');
    if (!in_array('ledger_account_id', $cashColumns, true)) $pdo->exec("ALTER TABLE cash_accounts ADD ledger_account_id VARCHAR(64) NULL AFTER branch_id");
    if (!in_array('bank_name', $cashColumns, true)) $pdo->exec("ALTER TABLE cash_accounts ADD bank_name VARCHAR(100) NULL AFTER ledger_account_id");
    if (!in_array('account_number', $cashColumns, true)) $pdo->exec("ALTER TABLE cash_accounts ADD account_number VARCHAR(60) NULL AFTER bank_name");
    if (!in_array('account_holder', $cashColumns, true)) $pdo->exec("ALTER TABLE cash_accounts ADD account_holder VARCHAR(120) NULL AFTER account_number");
    $purchasePaymentTable = $pdo->query("SHOW TABLES LIKE 'purchase_payments'")->fetchColumn();
    if ($purchasePaymentTable) {
        $purchasePaymentColumns = array_column($pdo->query("SHOW COLUMNS FROM purchase_payments")->fetchAll(), 'Field');
        if (!in_array('account_id', $purchasePaymentColumns, true)) $pdo->exec("ALTER TABLE purchase_payments ADD account_id VARCHAR(64) NULL AFTER payment_method");
        if (!in_array('branch_id', $purchasePaymentColumns, true)) $pdo->exec("ALTER TABLE purchase_payments ADD branch_id VARCHAR(64) NULL AFTER notes");
        $pdo->exec("UPDATE purchase_payments pp JOIN purchase_invoices pi ON pi.id COLLATE utf8mb4_unicode_ci=pp.invoice_id COLLATE utf8mb4_unicode_ci SET pp.branch_id=pi.branch_id WHERE pp.branch_id IS NULL OR pp.branch_id=''");
        $pdo->exec("UPDATE purchase_payments SET account_id=bank_account WHERE (account_id IS NULL OR account_id='') AND bank_account IS NOT NULL AND bank_account<>''");
    }
    $coaIds = seedChartOfAccounts($pdo);
    alignChartOfAccountsWithAccurate($pdo);
    $pdo->exec("CREATE TABLE IF NOT EXISTS customer_payments (
        id VARCHAR(64) PRIMARY KEY, payment_number VARCHAR(40) NOT NULL UNIQUE, invoice_id VARCHAR(64) NOT NULL,
        date DATE NOT NULL, amount DECIMAL(15,2) NOT NULL DEFAULT 0, payment_method VARCHAR(30) NOT NULL DEFAULT 'Tunai',
        account_id VARCHAR(64) NULL, account_name VARCHAR(120) NULL, notes VARCHAR(255) NULL, branch_id VARCHAR(64) NOT NULL,
        created_by VARCHAR(64) NULL, created_by_name VARCHAR(150) NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_customer_payment_invoice (invoice_id), INDEX idx_customer_payment_date (date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->exec("CREATE TABLE IF NOT EXISTS customer_payment_sequences (
        branch_id VARCHAR(64) NOT NULL, period CHAR(4) NOT NULL, last_number INT UNSIGNED NOT NULL DEFAULT 0,
        PRIMARY KEY (branch_id, period)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->exec("CREATE TABLE IF NOT EXISTS customer_payment_audit_logs (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, payment_id VARCHAR(64) NULL,
        payment_number VARCHAR(40) NOT NULL, invoice_id VARCHAR(64) NOT NULL, action VARCHAR(30) NOT NULL,
        reason VARCHAR(255) NULL, snapshot_json LONGTEXT NULL, user_id VARCHAR(64) NULL,
        user_name VARCHAR(150) NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_payment_audit_invoice (invoice_id), INDEX idx_payment_audit_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->exec("CREATE TABLE IF NOT EXISTS branch_deposits (
        id VARCHAR(64) PRIMARY KEY, deposit_number VARCHAR(40) NOT NULL UNIQUE, date DATE NOT NULL,
        branch_id VARCHAR(20) NOT NULL, source_account_id VARCHAR(64) NOT NULL, destination_account_id VARCHAR(64) NOT NULL,
        amount DECIMAL(15,2) NOT NULL, status ENUM('Dikirim','Terverifikasi','Ditolak') NOT NULL DEFAULT 'Dikirim',
        notes VARCHAR(255) NULL, proof_url VARCHAR(255) NULL, created_by VARCHAR(64) NULL, created_by_name VARCHAR(150) NULL,
        verified_by VARCHAR(64) NULL, verified_by_name VARCHAR(150) NULL, verified_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, INDEX idx_deposit_branch (branch_id), INDEX idx_deposit_date (date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->exec("CREATE TABLE IF NOT EXISTS technician_attendance (
        id VARCHAR(64) PRIMARY KEY, attendance_date DATE NOT NULL, user_id VARCHAR(64) NOT NULL,
        user_name VARCHAR(150) NOT NULL, branch_id VARCHAR(20) NOT NULL,
        status ENUM('Hadir','Izin','Sakit','Libur','Alpha') NOT NULL DEFAULT 'Hadir',
        check_in TIME NULL, check_out TIME NULL, late_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 0,
        notes VARCHAR(255) NULL, created_by VARCHAR(64) NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_attendance_day (attendance_date,user_id,branch_id),
        INDEX idx_attendance_date (attendance_date), INDEX idx_attendance_branch (branch_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->exec("CREATE TABLE IF NOT EXISTS bonus_rules (
        id VARCHAR(64) PRIMARY KEY, name VARCHAR(150) NOT NULL,
        metric ENUM('attendance_days','completed_work_orders','paid_revenue','late_minutes','absence_days') NOT NULL,
        calculation_mode ENUM('per_unit','threshold') NOT NULL DEFAULT 'per_unit',
        operator_symbol ENUM('gte','lte','eq') NOT NULL DEFAULT 'gte', threshold_value DECIMAL(15,2) NOT NULL DEFAULT 0,
        result_type ENUM('points','fixed') NOT NULL DEFAULT 'points', result_value DECIMAL(15,2) NOT NULL DEFAULT 0,
        branch_id VARCHAR(20) NULL, is_active TINYINT(1) NOT NULL DEFAULT 1,
        valid_from DATE NULL, valid_until DATE NULL, created_by VARCHAR(64) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_bonus_rule_branch (branch_id), INDEX idx_bonus_rule_metric (metric)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->exec("CREATE TABLE IF NOT EXISTS bonus_runs (
        id VARCHAR(64) PRIMARY KEY, period CHAR(7) NOT NULL, branch_id VARCHAR(20) NOT NULL,
        bonus_pool DECIMAL(15,2) NOT NULL DEFAULT 0, total_points DECIMAL(15,2) NOT NULL DEFAULT 0,
        total_bonus DECIMAL(15,2) NOT NULL DEFAULT 0,
        status ENUM('Draft','Disetujui','Dibayar') NOT NULL DEFAULT 'Draft', snapshot_json LONGTEXT NOT NULL,
        created_by VARCHAR(64) NULL, created_by_name VARCHAR(150) NULL, approved_by_name VARCHAR(150) NULL,
        approved_at DATETIME NULL, paid_at DATETIME NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_bonus_run_period (period), INDEX idx_bonus_run_branch (branch_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $defaultBonusRules = [
        ['BONUS-ATTENDANCE','Hadir penuh','attendance_days','per_unit','gte',0,'points',1],
        ['BONUS-WO','WO selesai','completed_work_orders','per_unit','gte',0,'points',2],
        ['BONUS-REVENUE','Pendapatan terbayar per Rp1 juta','paid_revenue','per_unit','gte',1000000,'points',1],
        ['BONUS-LATE','Penalti keterlambatan per 15 menit','late_minutes','per_unit','gte',15,'points',-0.5],
        ['BONUS-ABSENT','Penalti alpha','absence_days','per_unit','gte',0,'points',-3],
    ];
    $bonusSeed = $pdo->prepare("INSERT IGNORE INTO bonus_rules(id,name,metric,calculation_mode,operator_symbol,threshold_value,result_type,result_value,is_active) VALUES(?,?,?,?,?,?,?,?,1)");
    foreach ($defaultBonusRules as $bonusRule) $bonusSeed->execute($bonusRule);

    // Setiap cabang memiliki satu gudang utama. ID mengikuti cabang agar deterministik.
    $branches = $pdo->query("SELECT id, code, name FROM branches")->fetchAll();
    $branchMappingKey = 'branch_coa_mapping_v1';
    $branchMappingCheck = $pdo->prepare('SELECT COUNT(*) FROM app_schema_migrations WHERE migration_key=?');
    $branchMappingCheck->execute([$branchMappingKey]);
    $branchMappingPending = (int)$branchMappingCheck->fetchColumn() === 0;
    $warehouseInsert = $pdo->prepare("
        INSERT IGNORE INTO warehouses (id, code, name, branch_id, is_default, is_sellable, is_active)
        VALUES (?, ?, ?, ?, 1, 1, 1)
    ");
    if (!empty($branches)) {
        $pdo->prepare("INSERT IGNORE INTO warehouses(id,code,name,address,branch_id,is_default,is_sellable,is_system,is_active) VALUES('WH-TRANSIT','TRANSIT','Transit (AOL System)','Gudang sementara barang dalam perjalanan',?,0,0,1,1)")
            ->execute([(string)$branches[0]['id']]);
    }
    foreach ($branches as $branch) {
        $warehouseInsert->execute([
            'WH-' . substr(preg_replace('/[^A-Za-z0-9]/', '', $branch['id']), -12),
            'GD-' . $branch['code'],
            'GUDANG UTAMA ' . $branch['name'],
            $branch['id'],
        ]);
        $normalizedBranch = strtoupper((string)$branch['name']);
        $branchLedger = str_contains($normalizedBranch,'PERINTIS')
            ? ['PR.110102','PR.110101']
            : (str_contains($normalizedBranch,'CAKALANG') ? ['CK.1101-01','CK.1101-02'] : (str_contains($normalizedBranch,'MAMUJU') ? ['MM.1101-01','MM.1101-02'] : [null,null]));
        if ($branchLedger[0] && isset($coaIds[$branchLedger[0]],$coaIds[$branchLedger[1]])) {
            $cashId = 'CASH-' . $branch['id'];
            $bankId = 'BANK-' . $branch['id'];
            $cashAccount = $pdo->prepare("INSERT IGNORE INTO cash_accounts(id,code,name,account_type,branch_id,ledger_account_id,is_active) VALUES(?,?,?,?,?,?,1)");
            $cashAccount->execute([$cashId,'KAS-'.$branch['code'],'KAS TUNAI '.$branch['name'],'cash',$branch['id'],$coaIds[$branchLedger[0]]]);
            $bankAccount = $pdo->prepare("INSERT IGNORE INTO cash_accounts(id,code,name,account_type,branch_id,ledger_account_id,is_active) VALUES(?,?,?,?,?,?,1)");
            $bankAccount->execute([$bankId,'BANK-'.$branch['code'],'BANK / TRANSFER '.$branch['name'],'bank',$branch['id'],$coaIds[$branchLedger[1]]]);
            if ($branchMappingPending) {
                $setting = $pdo->prepare("INSERT INTO branch_account_settings(branch_id,cash_account_id,bank_account_id,qris_account_id,deposit_destination_account_id,receivable_coa_id,service_revenue_coa_id,goods_revenue_coa_id,inventory_coa_id)
                    VALUES(?,?,?,NULL,?,?,?,?,?) ON DUPLICATE KEY UPDATE cash_account_id=VALUES(cash_account_id),bank_account_id=VALUES(bank_account_id),qris_account_id=NULL,deposit_destination_account_id=VALUES(deposit_destination_account_id),receivable_coa_id=VALUES(receivable_coa_id),service_revenue_coa_id=VALUES(service_revenue_coa_id),goods_revenue_coa_id=VALUES(goods_revenue_coa_id),inventory_coa_id=VALUES(inventory_coa_id)");
                $setting->execute([$branch['id'],$cashId,$bankId,$bankId,$coaIds['110301'],$coaIds['400002'],$coaIds['400001'],$coaIds['110401']]);
            }
        }
    }
    if ($branchMappingPending) {
        $markBranchMapping = $pdo->prepare('INSERT INTO app_schema_migrations(migration_key) VALUES(?)');
        $markBranchMapping->execute([$branchMappingKey]);
    }
    $cashLedgerRepairKey = 'repair_branch_cash_ledger_mapping_20261005_v1';
    $cashLedgerRepairCheck = $pdo->prepare('SELECT COUNT(*) FROM app_schema_migrations WHERE migration_key=?');
    $cashLedgerRepairCheck->execute([$cashLedgerRepairKey]);
    if ((int)$cashLedgerRepairCheck->fetchColumn() === 0) {
        $cashLedgerByBranch = $pdo->query('SELECT id,name FROM branches')->fetchAll();
        $repairAccount = $pdo->prepare('UPDATE cash_accounts SET ledger_account_id=? WHERE id=? AND branch_id=?');
        foreach ($cashLedgerByBranch as $branch) {
            $name = strtoupper((string)$branch['name']);
            $codes = str_contains($name,'PERINTIS')
                ? ['PR.110102','PR.110101']
                : (str_contains($name,'CAKALANG') ? ['CK.1101-01','CK.1101-02'] : (str_contains($name,'MAMUJU') ? ['MM.1101-01','MM.1101-02'] : []));
            if (count($codes) !== 2) continue;
            $repairAccount->execute([$coaIds[$codes[0]] ?? null,'CASH-'.$branch['id'],$branch['id']]);
            $repairAccount->execute([$coaIds[$codes[1]] ?? null,'BANK-'.$branch['id'],$branch['id']]);
        }
        $pdo->prepare('INSERT INTO app_schema_migrations(migration_key) VALUES(?)')->execute([$cashLedgerRepairKey]);
    }
    $pdo->exec("UPDATE cash_accounts SET is_active=0 WHERE account_type='qris' OR code LIKE '%QRIS%'");

    // Database yang sudah pernah dipakai dapat memiliki tabel pembayaran versi lama.
    // Lengkapi kolom akun di sini (di dalam bootstrap schema), bukan di helper
    // validasi tanggal yang belum tentu pernah dipanggil.
    if ($pdo->query("SHOW TABLES LIKE 'customer_payments'")->fetch()) {
        $paymentColumns = array_column($pdo->query("SHOW COLUMNS FROM customer_payments")->fetchAll(), 'Field');
        if (!in_array('account_id', $paymentColumns, true)) {
            $pdo->exec("ALTER TABLE customer_payments ADD account_id VARCHAR(64) NULL AFTER payment_method");
        }
        if (!in_array('account_name', $paymentColumns, true)) {
            $pdo->exec("ALTER TABLE customer_payments ADD account_name VARCHAR(120) NULL AFTER account_id");
        }
        // QRIS lama digabung ke Transfer dan diarahkan ke bank cabang.
        $pdo->exec("UPDATE customer_payments SET payment_method='Transfer' WHERE payment_method IN ('QRIS','QRIS/Transfer')");
        if ($pdo->query("SHOW TABLES LIKE 'sales_invoices'")->fetch()) {
            $pdo->exec("UPDATE sales_invoices SET payment_method='Transfer' WHERE payment_method IN ('QRIS','QRIS/Transfer')");
        }
        $pdo->exec("
            UPDATE customer_payments p
            JOIN branch_account_settings s ON s.branch_id COLLATE utf8mb4_unicode_ci=p.branch_id COLLATE utf8mb4_unicode_ci
            JOIN cash_accounts a ON a.id COLLATE utf8mb4_unicode_ci=(CASE
                WHEN p.payment_method='Tunai' THEN s.cash_account_id ELSE s.bank_account_id END) COLLATE utf8mb4_unicode_ci
            LEFT JOIN cash_accounts old_a ON old_a.id COLLATE utf8mb4_unicode_ci=p.account_id COLLATE utf8mb4_unicode_ci
            SET p.account_id=a.id,p.account_name=a.name
            WHERE p.account_id IS NULL OR p.account_name IS NULL
               OR (p.payment_method<>'Tunai' AND old_a.account_type<>'bank')
        ");
    }
    grantInitialPaymentPermissions($pdo);
    $pdo->beginTransaction();
    try {
        lockInventoryMutation($pdo);
        $invalidDefaultWarehouse=$pdo->query("
            SELECT s.branch_id
            FROM (SELECT DISTINCT branch_id FROM branch_item_stocks) s
            LEFT JOIN warehouses w ON w.branch_id COLLATE utf8mb4_unicode_ci = s.branch_id
                AND w.is_default=1 AND w.is_active=1
            GROUP BY s.branch_id
            HAVING COUNT(w.id)<>1
            LIMIT 1 FOR UPDATE
        ")->fetchColumn();
        if($invalidDefaultWarehouse!==false)throw new RuntimeException('Setiap cabang bersaldo wajib memiliki tepat satu gudang default aktif');
        $pdo->exec("
            INSERT IGNORE INTO warehouse_stocks (warehouse_id, item_id, quantity, reserved_quantity, stock_version)
            SELECT w.id, s.item_id, s.stock, GREATEST(0, s.stock - s.sellable_stock),
                CASE WHEN s.stock<>0 OR GREATEST(0, s.stock - s.sellable_stock)<>0 THEN 1 ELSE 0 END
            FROM branch_item_stocks s
            JOIN warehouses w ON w.branch_id COLLATE utf8mb4_unicode_ci = s.branch_id AND w.is_default = 1 AND w.is_active=1
        ");
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
    ensureInventoryLedgerReady($pdo);
    ensureTableColumn($pdo,'users','is_owner','TINYINT(1) NOT NULL DEFAULT 0');
    $pdo->exec("
        INSERT IGNORE INTO user_branch_access (user_id, branch_id)
        SELECT u.id, b.id FROM users u JOIN branches b WHERE u.is_owner = 1
    ");
    $pdo->exec("
        INSERT IGNORE INTO user_branch_access (user_id, branch_id)
        SELECT id, branch_id FROM users WHERE branch_id IS NOT NULL AND branch_id <> ''
    ");
    if ($pdo->query("SHOW TABLES LIKE 'sales_invoices'")->fetch()) {
        $invoiceColumns = array_column($pdo->query("SHOW COLUMNS FROM sales_invoices")->fetchAll(), 'Field');
        if (!in_array('payment_method', $invoiceColumns, true)) {
            $pdo->exec("ALTER TABLE sales_invoices ADD payment_method VARCHAR(30) NOT NULL DEFAULT 'Tunai' AFTER payment");
        }
    }
}

function ensureBranchUsageAccountMappingSchema(PDO $pdo): void {
    if (!$pdo->query("SHOW TABLES LIKE 'branch_account_settings'")->fetchColumn()) return;
    ensureTableColumn($pdo,'branch_account_settings','inventory_usage_coa_id','VARCHAR(64) NULL AFTER inventory_coa_id');
}

function ensureBranchAccountMappingV2Schema(PDO $pdo): void {
    if (!$pdo->query("SHOW TABLES LIKE 'branch_account_settings'")->fetchColumn()) return;
    $after = 'inventory_usage_coa_id';
    foreach (BRANCH_COA_FIELDS as $field) {
        if ($field['column'] === 'inventory_usage_coa_id') continue;
        ensureTableColumn($pdo, 'branch_account_settings', $field['column'], "VARCHAR(64) NULL AFTER {$after}");
        $after = $field['column'];
    }
}

function grantInitialStockOpnamePermissions(PDO $pdo): void {
    if (!$pdo->query("SHOW TABLES LIKE 'roles'")->fetch()) return;
    $pdo->exec("CREATE TABLE IF NOT EXISTS app_schema_migrations (
        migration_key VARCHAR(100) NOT NULL PRIMARY KEY,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $marker = 'api_support_20260903_historical_stock_opname_permissions_v1';
    $pdo->beginTransaction();
    try {
        $markerLock = $pdo->prepare("SELECT migration_key FROM app_schema_migrations WHERE migration_key=? FOR UPDATE");
        $markerLock->execute([$marker]);
        if ($markerLock->fetchColumn() !== false) {
            $pdo->commit();
            return;
        }
        $roleRows = $pdo->query("SELECT id,code,name,permissions FROM roles ORDER BY id FOR UPDATE")->fetchAll();
        $roleUpdate = $pdo->prepare("UPDATE roles SET permissions=? WHERE id=?");
        foreach ($roleRows as $roleRow) {
            $permissions = json_decode((string)($roleRow['permissions'] ?? '[]'), true);
            if (!is_array($permissions)) $permissions = [];
            $next = $permissions;
            if (in_array('item:view', $permissions, true)) {
                $next[] = 'stock_opname:view';
                $next[] = 'stock_opname:count';
            }
            if (in_array('item:create', $permissions, true)) $next[] = 'stock_opname:create';
            if (in_array('item:delete', $permissions, true)) $next[] = 'stock_opname:delete';
            $roleCode = strtoupper(trim((string)($roleRow['code'] ?? '')));
            $roleName = strtolower(trim((string)($roleRow['name'] ?? '')));
            if ($roleCode === 'ADM' || str_contains($roleName, 'administrator')) $next[] = 'stock_opname:post';
            $next = array_values(array_unique($next));
            if ($next !== $permissions) $roleUpdate->execute([json_encode($next), $roleRow['id']]);
        }
        $markerInsert = $pdo->prepare("INSERT INTO app_schema_migrations (migration_key) VALUES (?)");
        $markerInsert->execute([$marker]);
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

/**
 * Menjalankan bootstrap skema API sekali per versi aplikasi.
 *
 * Instalasi lama tetap aman: tabel penanda dibuat terlebih dahulu dan marker
 * baru ditulis setelah seluruh bootstrap berhasil. Jika bootstrap gagal,
 * request berikutnya akan mencoba lagi seperti perilaku lama.
 * Saat isi ensureApiSupportTables() berubah, nilai version di router wajib
 * dinaikkan agar perubahan baru tetap diterapkan pada hosting yang sudah aktif.
 */
function ensureApiSupportTablesVersioned(PDO $pdo, string $version): void {
    $version = trim($version);
    if ($version === '') {
        ensureApiSupportTables($pdo);
    } else {
        if ($version === 'api_support_20260903_historical_stock_opname_v1') {
            grantInitialStockOpnamePermissions($pdo);
        }
        runVersionedApiBootstrap($pdo, $version, static function(PDO $pdo): void {
            ensureApiSupportTables($pdo);
        });
    }

    // Perbaikan data memiliki marker masing-masing dan sengaja berada di luar
    // marker bootstrap skema. Jika salah satu perbaikan gagal lalu menulis log,
    // request berikutnya tetap akan mencoba lagi sampai marker internal tercatat.
    foreach ([
        'production_integrity_repair_20260808' => 'runProductionIntegrityRepair20260808',
        'production_integrity_status_restore_20260808' => 'runProductionIntegrityRepair20260808StatusRestore',
        'vehicle_other_color_cleanup_20260817' => 'runVehicleOtherColorCleanup20260817',
    ] as $repairLock => $repairFunction) {
        withApiMigrationLock($pdo, $repairLock, static function(PDO $pdo) use ($repairFunction): void {
            $repairFunction($pdo);
        });
    }
}

function ensureApiMigrationTable(PDO $pdo): void {
    if (!$pdo->query("SHOW TABLES LIKE 'app_schema_migrations'")->fetchColumn()) {
        $pdo->exec("CREATE TABLE IF NOT EXISTS app_schema_migrations (
            migration_key VARCHAR(100) PRIMARY KEY,
            applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    }
}

function withInventorySchemaMigrationLock(PDO $pdo, callable $callback): void {
    $lockName='drac_inventory_schema_migration';
    $lockStmt=$pdo->prepare('SELECT GET_LOCK(?, 60)');
    $lockStmt->execute([$lockName]);
    if((int)$lockStmt->fetchColumn()!==1)throw new RuntimeException('Tidak dapat memperoleh kunci migration persediaan');
    try{
        $pdo->exec("CREATE TABLE IF NOT EXISTS inventory_operation_locks (
            lock_key VARCHAR(30) NOT NULL PRIMARY KEY,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        $pdo->exec("INSERT IGNORE INTO inventory_operation_locks(lock_key) VALUES('global')");
        $pdo->beginTransaction();
        $pdo->query("SELECT `lock_key` FROM `inventory_operation_locks` WHERE `lock_key`='global' FOR UPDATE")->fetchColumn();
        $pdo->commit();
        $callback($pdo);
    }catch(Throwable $error){
        if($pdo->inTransaction())$pdo->rollBack();
        throw $error;
    }finally{
        try{$release=$pdo->prepare('SELECT RELEASE_LOCK(?)');$release->execute([$lockName]);}catch(Throwable $ignored){}
    }
}

function withApiMigrationLock(PDO $pdo, string $key, callable $callback): void {
    $lockName = 'drac:' . substr(hash('sha256', $key), 0, 48);
    $lockStmt = $pdo->prepare('SELECT GET_LOCK(?, 15)');
    $lockStmt->execute([$lockName]);
    if ((int)$lockStmt->fetchColumn() !== 1) {
        throw new RuntimeException('Bootstrap database sedang dijalankan oleh request lain. Silakan coba kembali.');
    }
    try {
        $callback($pdo);
    } finally {
        try {
            $releaseStmt = $pdo->prepare('SELECT RELEASE_LOCK(?)');
            $releaseStmt->execute([$lockName]);
        } catch (Throwable $ignored) {
            // Named lock otomatis dilepas ketika koneksi database berakhir.
        }
    }
}

function runVersionedApiBootstrap(PDO $pdo, string $version, callable $bootstrap): void {
    // Dicatat sebelum cek marker, supaya endpoint schema-status tahu semua kunci yang diharapkan.
    $GLOBALS['drac_api_bootstrap_keys'][$version] = true;
    ensureApiMigrationTable($pdo);
    $check = $pdo->prepare('SELECT COUNT(*) FROM app_schema_migrations WHERE migration_key=?');
    $check->execute([$version]);
    if ((int)$check->fetchColumn() > 0) return;
    $apply=static function(PDO $pdo) use ($version, $bootstrap): void {
        // Request yang menunggu lock wajib memeriksa marker kembali.
        $check = $pdo->prepare('SELECT COUNT(*) FROM app_schema_migrations WHERE migration_key=?');
        $check->execute([$version]);
        if ((int)$check->fetchColumn() > 0) return;
        $bootstrap($pdo);
        $pdo->prepare('INSERT IGNORE INTO app_schema_migrations(migration_key) VALUES(?)')->execute([$version]);
    };
    if($version==='api_support_20260903_historical_stock_opname_v1')withInventorySchemaMigrationLock($pdo,$apply);
    else withApiMigrationLock($pdo,'bootstrap:'.$version,$apply);
}

/**
 * Ringkasan status migrasi: kunci bootstrap yang belum tercatat di app_schema_migrations
 * dan kolom penting yang belum ada. Nama tabel/kolom hanya huruf, angka, dan garis bawah.
 */
function apiSchemaStatus(PDO $pdo, array $expectedKeys, array $columnChecks): array {
    $expectedKeys = array_values(array_unique(array_map('strval', $expectedKeys)));
    $rows = $pdo->query('SELECT migration_key, applied_at FROM app_schema_migrations')->fetchAll();
    $applied = [];
    $lastAppliedAt = null;
    foreach ($rows as $row) {
        $applied[(string)$row['migration_key']] = true;
        $at = (string)($row['applied_at'] ?? '');
        if ($at !== '' && ($lastAppliedAt === null || strcmp($at, $lastAppliedAt) > 0)) $lastAppliedAt = $at;
    }
    $pending = array_values(array_filter($expectedKeys, static fn(string $key): bool => !isset($applied[$key])));
    $columns = [];
    foreach ($columnChecks as [$table, $column]) {
        $table = (string)$table;
        $column = (string)$column;
        $exists = false;
        if (preg_match('/^[A-Za-z0-9_]+$/', $table) && preg_match('/^[A-Za-z0-9_]+$/', $column)) {
            try {
                $pdo->query('SELECT `'.$column.'` FROM `'.$table.'` LIMIT 0');
                $exists = true;
            } catch (Throwable $error) {
                $exists = false;
            }
        }
        $columns[] = ['table' => $table, 'column' => $column, 'exists' => $exists];
    }
    $missingColumns = array_filter($columns, static fn(array $item): bool => !$item['exists']);
    return [
        'ok' => $pending === [] && $missingColumns === [],
        'migrations' => [
            'expected' => count($expectedKeys),
            'applied' => count($expectedKeys) - count($pending),
            'pending' => $pending,
            'lastAppliedAt' => $lastAppliedAt,
        ],
        'columns' => $columns,
    ];
}

function getBearerToken(): string {
    // Cookie HttpOnly menjadi sumber utama. Bearer token tetap didukung
    // sementara agar sesi lama tidak terputus saat pembaruan diterapkan.
    $cookieToken = trim((string)($_COOKIE['drac_session'] ?? ''));
    if ($cookieToken !== '') return $cookieToken;
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    return preg_match('/^Bearer\s+(.+)$/i', $header, $match) ? trim($match[1]) : '';
}

function requireAuthenticatedUser(PDO $pdo): array {
    static $authenticatedUser = null;
    if (is_array($authenticatedUser)) return $authenticatedUser;

    $token = getBearerToken();
    if ($token === '') respondError('Sesi login diperlukan', 401);
    $stmt = $pdo->prepare("
        SELECT u.* FROM api_sessions s
        JOIN users u ON u.id = s.user_id COLLATE utf8mb4_unicode_ci
        WHERE s.token_hash = ? AND s.expires_at > NOW() AND s.revoked_at IS NULL AND u.is_active = 1
    ");
    $stmt->execute([hash('sha256', $token)]);
    $user = $stmt->fetch();
    if (!$user) respondError('Sesi login tidak valid atau kedaluwarsa', 401);
    if (empty($user['is_owner'])) {
        $idleStmt=$pdo->prepare("
            SELECT
                COALESCE(r.idle_timeout_minutes, 30) AS idle_timeout_minutes,
                CASE
                    WHEN s.last_activity IS NOT NULL
                     AND COALESCE(r.idle_timeout_minutes, 30) > 0
                     AND TIMESTAMPDIFF(SECOND, s.last_activity, NOW()) >= COALESCE(r.idle_timeout_minutes, 30) * 60
                    THEN 1 ELSE 0
                END AS idle_expired
            FROM api_sessions s LEFT JOIN user_login_rules r ON r.user_id=s.user_id COLLATE utf8mb4_unicode_ci
            WHERE s.token_hash=?
        ");
        $idleStmt->execute([hash('sha256',$token)]);$idle=$idleStmt->fetch();
        $minutes=(int)($idle['idle_timeout_minutes']??30);
        // Bandingkan waktu sepenuhnya di MySQL. Membandingkan DATETIME MySQL
        // dengan time() PHP dapat langsung mengeluarkan user saat zona waktu
        // server database berbeda dengan zona waktu PHP.
        if($minutes>0&&!empty($idle['idle_expired'])){
            $pdo->prepare("UPDATE api_sessions SET revoked_at=NOW() WHERE token_hash=?")->execute([hash('sha256',$token)]);
            writeLoginAudit($pdo,$user['id'],$user['username'],'session_revoked','Otomatis logout karena tidak aktif');
            respondError('Sesi berakhir karena tidak ada aktivitas',401);
        }
    }
    $pdo->prepare("UPDATE api_sessions SET last_activity=NOW() WHERE token_hash=?")->execute([hash('sha256', $token)]);
    $authenticatedUser = $user;
    return $authenticatedUser;
}

function lockAuthenticatedActor(PDO $pdo, array $actor): array {
    $userStmt = $pdo->prepare('SELECT * FROM users WHERE id=? AND is_active=1 FOR UPDATE');
    $userStmt->execute([(string)($actor['id'] ?? '')]);
    $lockedActor = $userStmt->fetch();
    if (!$lockedActor) throw new DomainException('Akun tidak lagi aktif', 403);

    $roleId = trim((string)($lockedActor['role_id'] ?? ''));
    if ($roleId !== '') {
        $roleStmt = $pdo->prepare('SELECT id FROM roles WHERE id=? FOR UPDATE');
        $roleStmt->execute([$roleId]);
        $roleStmt->fetch();
    }
    $accessStmt = $pdo->prepare('SELECT branch_id FROM user_branch_access WHERE user_id=? FOR UPDATE');
    $accessStmt->execute([(string)$lockedActor['id']]);
    $accessStmt->fetchAll();
    return $lockedActor;
}

function lockInventoryMutation(PDO $pdo): void {
    $lock = $pdo->query("SELECT lock_key FROM inventory_operation_locks WHERE lock_key='global' FOR UPDATE")->fetchColumn();
    if ($lock !== 'global') throw new RuntimeException('Kunci transaksi persediaan tidak tersedia');
    $currentConnection=(int)$pdo->query('SELECT CONNECTION_ID()')->fetchColumn();
    $migrationConnection = $pdo->query("SELECT IS_USED_LOCK('drac_inventory_schema_migration')")->fetchColumn();
    if ($migrationConnection !== false && $migrationConnection !== null && (int)$migrationConnection!==$currentConnection) throw new DomainException('Pemeliharaan schema persediaan sedang berlangsung', 409);
}

function permissionsFromRoleRecord(array $role): array {
    $permissions = json_decode((string)($role['permissions'] ?? '[]'), true);
    $permissions = is_array($permissions) ? array_map('strval', $permissions) : [];
    $roleCode = strtoupper(trim((string)($role['code'] ?? '')));
    $roleName = strtolower(trim((string)($role['name'] ?? '')));
    if ($roleCode === 'TKN' || str_contains($roleName, 'teknisi') || str_contains($roleName, 'technician')) {
        $permissions = array_merge($permissions, [
            'ai:view',
            'wo:view', 'wo:create', 'wo:edit',
            'customer:view', 'customer:create', 'customer:edit',
            'vehicle:view', 'vehicle:create', 'vehicle:edit',
            'item:view',
        ]);
    }
    return array_values(array_unique($permissions));
}

function assertLockedInventoryPermission(array $authorization, string $permission): void {
    if (!empty($authorization['actor']['is_owner']) || in_array('*', $authorization['permissions'], true) || in_array($permission, $authorization['permissions'], true)) return;
    // These operations are available to administrators and explicitly authorized roles.
    if (in_array($permission, ['stock_adjustment:hpp', 'receipt:supplier'], true)) {
        $role = $authorization['role'] ?? [];
        if (strtoupper(trim((string)($role['code'] ?? ''))) === 'ADM' || strtolower(trim((string)($role['name'] ?? ''))) === 'administrator') return;
    }
    throw new DomainException('Akun tidak memiliki izin ' . $permission, 403);
}

function assertLockedInventoryBranchAccess(array $authorization, string $branchId): void {
    if ($branchId === '') throw new InvalidArgumentException('Cabang wajib dipilih');
    $actor = $authorization['actor'] ?? [];
    if (!empty($actor['is_owner']) || in_array('*', $authorization['permissions'] ?? [], true) || in_array('all_branches', $authorization['permissions'] ?? [], true)) return;
    $actorId = (string)($actor['id'] ?? '');
    $branches = $authorization['branchAccess'][$actorId] ?? [];
    if (isset($actor['branch_id']) && (string)$actor['branch_id'] !== '') $branches[] = (string)$actor['branch_id'];
    if (in_array($branchId, $branches, true)) return;
    throw new DomainException('Akun tidak memiliki akses ke cabang tersebut', 403);
}

function lockedInventoryDelegatedUser(array $authorization, string $userId, string $label): array {
    $user = $authorization['users'][$userId] ?? null;
    if (!$user || empty($user['is_active'])) throw new InvalidArgumentException($label . ' tidak lagi aktif');
    if (empty($user['is_owner']) && empty($authorization['rolesByUser'][$userId]['is_active'])) throw new InvalidArgumentException($label . ' tidak lagi memiliki peran aktif');
    return $user;
}

function lockedInventoryDelegatedUserForBranch(array $authorization, string $userId, string $branchId, string $label): array {
    $user = lockedInventoryDelegatedUser($authorization, $userId, $label);
    $permissions=$authorization['permissionsByUser'][$userId]??[];
    if (!empty($user['is_owner']) || in_array('*',$permissions,true) || in_array('all_branches',$permissions,true)) return $user;
    $branches = $authorization['branchAccess'][$userId] ?? [];
    if (isset($user['branch_id']) && (string)$user['branch_id'] !== '') $branches[] = (string)$user['branch_id'];
    if (!in_array($branchId, $branches, true)) throw new InvalidArgumentException($label . ' tidak lagi bertugas di cabang tersebut');
    return $user;
}

function lockInventoryWarehousesForAuthorization(PDO $pdo, array $authorization, array $warehouseIds, string $deniedMessage='Gudang tidak tersedia untuk akun ini', int $deniedStatus=403): array {
    $ids=array_values(array_unique(array_filter(array_map(static fn($id):string=>trim((string)$id),$warehouseIds),static fn(string $id):bool=>$id!=='')));
    sort($ids,SORT_STRING);
    if(!$ids)throw new DomainException($deniedMessage,$deniedStatus);
    $placeholders=implode(',',array_fill(0,count($ids),'?'));
    $stmt=$pdo->prepare("SELECT id,branch_id,is_active,is_system FROM warehouses WHERE id IN ($placeholders) ORDER BY id FOR UPDATE");
    $stmt->execute($ids);
    $warehouses=[];
    foreach($stmt->fetchAll() as $warehouse){
        try{assertLockedInventoryBranchAccess($authorization,(string)$warehouse['branch_id']);}
        catch(DomainException $error){throw new DomainException($deniedMessage,$deniedStatus,$error);}
        $warehouses[(string)$warehouse['id']]=$warehouse;
    }
    if(count($warehouses)!==count($ids))throw new DomainException($deniedMessage,$deniedStatus);
    return $warehouses;
}

function lockActiveInventoryWarehouses(PDO $pdo, array $warehouseIds): array {
    $ids = array_values(array_unique(array_filter(array_map(static fn($id): string => trim((string)$id), $warehouseIds), static fn(string $id): bool => $id !== '')));
    sort($ids, SORT_STRING);
    if (!$ids) throw new InvalidArgumentException('Gudang wajib dipilih');
    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $stmt = $pdo->prepare("SELECT * FROM warehouses WHERE id IN ($placeholders) ORDER BY id FOR UPDATE");
    $stmt->execute($ids);
    $warehouses = [];
    foreach ($stmt->fetchAll() as $warehouse) {
        if (empty($warehouse['is_active']) || !empty($warehouse['is_system'])) throw new InvalidArgumentException('Gudang sudah nonaktif atau tidak dapat digunakan');
        $warehouses[(string)$warehouse['id']] = $warehouse;
    }
    if (count($warehouses) !== count($ids)) throw new InvalidArgumentException('Gudang tidak ditemukan');
    $branchIds = array_values(array_unique(array_map(static fn(array $warehouse): string => (string)$warehouse['branch_id'], array_values($warehouses))));
    sort($branchIds, SORT_STRING);
    $branchPlaceholders = implode(',', array_fill(0, count($branchIds), '?'));
    $branchStmt = $pdo->prepare("SELECT id,is_active FROM branches WHERE id IN ($branchPlaceholders) ORDER BY id FOR UPDATE");
    $branchStmt->execute($branchIds);
    $activeBranches = [];
    foreach ($branchStmt->fetchAll() as $branch) if (!empty($branch['is_active'])) $activeBranches[(string)$branch['id']] = true;
    if (count($activeBranches) !== count($branchIds)) throw new InvalidArgumentException('Cabang gudang sudah nonaktif');
    return $warehouses;
}

function lockActiveInventoryItems(PDO $pdo, array $itemIds): array {
    $ids = array_values(array_unique(array_filter(array_map(static fn($id): string => trim((string)$id), $itemIds), static fn(string $id): bool => $id !== '')));
    sort($ids, SORT_STRING);
    if (!$ids) throw new InvalidArgumentException('Barang persediaan wajib dipilih');
    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $stmt = $pdo->prepare("SELECT id,code,name,category_name,unit,type,is_active FROM items WHERE id IN ($placeholders) ORDER BY id FOR UPDATE");
    $stmt->execute($ids);
    $items = [];
    foreach ($stmt->fetchAll() as $item) {
        if (empty($item['is_active']) || (string)$item['type'] !== 'Persediaan') throw new InvalidArgumentException('Barang persediaan sudah nonaktif atau tidak valid');
        $items[(string)$item['id']] = $item;
    }
    if (count($items) !== count($ids)) throw new InvalidArgumentException('Barang persediaan tidak ditemukan');
    return $items;
}

function assertLockedInventoryOwnerOrAdministrator(array $authorization): void {
    if (!empty($authorization['actor']['is_owner'])) return;
    $roleCode = strtoupper(trim((string)($authorization['role']['code'] ?? '')));
    $roleName = strtolower(trim((string)($authorization['role']['name'] ?? '')));
    if ($roleCode === 'ADM' || $roleName === 'administrator') return;
    throw new DomainException('Hanya Owner atau Administrator yang dapat mengubah penyesuaian stok', 403);
}

function assertLockedInventoryOwner(array $authorization): void {
    if (!empty($authorization['actor']['is_owner'])) return;
    throw new DomainException('Hanya Owner yang dapat melakukan pemeliharaan data', 403);
}

function lockInventoryMutationAuthorization(PDO $pdo, array $requestActor, string $requiredPermission, array $delegatedUserIds = []): array {
    $actorId = trim((string)($requestActor['id'] ?? ''));
    if ($actorId === '') throw new DomainException('Akun tidak lagi aktif', 403);
    $actorStmt = $pdo->prepare('SELECT * FROM users WHERE id=? FOR UPDATE');
    $actorStmt->execute([$actorId]);
    $lockedActor = $actorStmt->fetch() ?: null;
    if (!$lockedActor || empty($lockedActor['is_active'])) throw new DomainException('Akun tidak lagi aktif', 403);

    $role = [];
    if (empty($lockedActor['is_owner'])) {
        $roleStmt = $pdo->prepare('SELECT id,code,name,permissions,is_active FROM roles WHERE id=? FOR UPDATE');
        $roleStmt->execute([(string)($lockedActor['role_id'] ?? '')]);
        $role = $roleStmt->fetch() ?: [];
        if (!$role || empty($role['is_active'])) throw new DomainException('Peran akun tidak lagi aktif', 403);
    }
    $actorAccessStmt = $pdo->prepare('SELECT user_id,branch_id FROM user_branch_access WHERE user_id=? ORDER BY branch_id FOR UPDATE');
    $actorAccessStmt->execute([$actorId]);
    $branchAccess = [];
    foreach ($actorAccessStmt->fetchAll() as $access) $branchAccess[$actorId][] = (string)$access['branch_id'];

    $users = [$actorId => $lockedActor];
    $rolesByUser = empty($lockedActor['is_owner']) ? [$actorId => $role] : [];
    $permissionsByUser = [$actorId => !empty($lockedActor['is_owner']) ? ['*'] : permissionsFromRoleRecord($role)];
    $delegateIds = array_values(array_unique(array_filter(array_map(static fn($id): string => trim((string)$id), $delegatedUserIds), static fn(string $id): bool => $id !== '' && $id !== $actorId)));
    sort($delegateIds, SORT_STRING);
    if ($delegateIds) {
        $placeholders = implode(',', array_fill(0, count($delegateIds), '?'));
        $userStmt = $pdo->prepare("SELECT * FROM users WHERE id IN ($placeholders) ORDER BY id FOR UPDATE");
        $userStmt->execute($delegateIds);
        foreach ($userStmt->fetchAll() as $user) $users[(string)$user['id']] = $user;
        if(count($users)-1!==count($delegateIds))throw new InvalidArgumentException('Pengguna delegasi tidak lagi tersedia');
        $delegateRoleIds=[];
        foreach($delegateIds as $delegateId){
            $delegate=$users[$delegateId];
            if(empty($delegate['is_active']))throw new InvalidArgumentException('Pengguna delegasi tidak lagi aktif');
            if(empty($delegate['is_owner']))$delegateRoleIds[]=(string)($delegate['role_id']??'');
        }
        $delegateRoleIds=array_values(array_unique(array_filter($delegateRoleIds,static fn(string $id):bool=>$id!==''&&(string)($role['id']??'')!==$id)));
        sort($delegateRoleIds,SORT_STRING);
        $rolesById=[];
        if(!empty($role['id']))$rolesById[(string)$role['id']]=$role;
        if($delegateRoleIds){
            $rolePlaceholders=implode(',',array_fill(0,count($delegateRoleIds),'?'));
            $delegateRoleStmt=$pdo->prepare("SELECT id,code,name,permissions,is_active FROM roles WHERE id IN ($rolePlaceholders) ORDER BY id FOR UPDATE");
            $delegateRoleStmt->execute($delegateRoleIds);
            foreach($delegateRoleStmt->fetchAll() as $delegateRole)$rolesById[(string)$delegateRole['id']]=$delegateRole;
        }
        foreach($delegateIds as $delegateId){
            $delegate=$users[$delegateId];
            if(!empty($delegate['is_owner'])){$permissionsByUser[$delegateId]=['*'];continue;}
            $delegateRole=$rolesById[(string)($delegate['role_id']??'')]??null;
            if(!$delegateRole||empty($delegateRole['is_active']))throw new InvalidArgumentException('Peran pengguna delegasi tidak lagi aktif');
            $rolesByUser[$delegateId]=$delegateRole;
            $permissionsByUser[$delegateId]=permissionsFromRoleRecord($delegateRole);
        }
        $accessStmt = $pdo->prepare("SELECT user_id,branch_id FROM user_branch_access WHERE user_id IN ($placeholders) ORDER BY user_id,branch_id FOR UPDATE");
        $accessStmt->execute($delegateIds);
        foreach ($accessStmt->fetchAll() as $access) $branchAccess[(string)$access['user_id']][] = (string)$access['branch_id'];
    }
    $authorization = [
        'actor' => $lockedActor,
        'role' => $role,
        'permissions' => !empty($lockedActor['is_owner']) ? ['*'] : permissionsFromRoleRecord($role),
        'rolesByUser' => $rolesByUser,
        'permissionsByUser' => $permissionsByUser,
        'users' => $users,
        'branchAccess' => $branchAccess,
    ];
    assertLockedInventoryPermission($authorization, $requiredPermission);
    return $authorization;
}

function lockStockOpnameResultForAdjustment(PDO $pdo, string $adjustmentId): ?array {
    $stmt = $pdo->prepare('SELECT id,order_id,status FROM stock_count_results WHERE adjustment_id=? FOR UPDATE');
    $stmt->execute([$adjustmentId]);
    return $stmt->fetch() ?: null;
}

function getUserPermissions(PDO $pdo, array $user): array {
    if (!empty($user['is_owner'])) return ['*'];
    $stmt = $pdo->prepare("SELECT code, name, permissions FROM roles WHERE id = ? AND is_active = 1 LIMIT 1");
    $stmt->execute([$user['role_id'] ?? '']);
    $role = $stmt->fetch();
    if (!$role) return [];

    return permissionsFromRoleRecord($role);
}

function authenticatedUserHasPermission(PDO $pdo, array $user, string $permission): bool {
    return !empty($user['is_owner']) || in_array($permission, getUserPermissions($pdo, $user), true);
}

function authenticatedUserIsOwnerOrAdministrator(PDO $pdo, array $user): bool {
    if (!empty($user['is_owner'])) return true;
    $stmt = $pdo->prepare('SELECT code,name FROM roles WHERE id=? AND is_active=1 LIMIT 1');
    $stmt->execute([(string)($user['role_id'] ?? '')]);
    $role = $stmt->fetch() ?: [];
    return strtoupper(trim((string)($role['code'] ?? ''))) === 'ADM'
        || strtolower(trim((string)($role['name'] ?? ''))) === 'administrator';
}

function authenticatedUserCanMapReceiptSupplier(PDO $pdo, array $user): bool {
    return authenticatedUserIsOwnerOrAdministrator($pdo, $user)
        || authenticatedUserHasPermission($pdo, $user, 'receipt:supplier');
}

function requireAuthenticatedUserPermission(PDO $pdo, array $user, string $permission): void {
    if (authenticatedUserHasPermission($pdo, $user, $permission)) return;
    respondError('Akun tidak memiliki izin ' . $permission, 403);
}

function requireReportPermission(PDO $pdo, array $user, string $permission): void {
    if (authenticatedUserHasPermission($pdo, $user, 'report:view') || authenticatedUserHasPermission($pdo, $user, $permission)) return;
    respondError('Akun tidak memiliki izin ' . $permission, 403);
}

function authenticatedUserHasAnyReportPermission(PDO $pdo, array $user, array $permissions): bool {
    if (authenticatedUserHasPermission($pdo, $user, 'report:view')) return true;
    foreach ($permissions as $permission) if (authenticatedUserHasPermission($pdo, $user, (string)$permission)) return true;
    return false;
}

function requireAnyReportPermission(PDO $pdo, array $user, array $permissions): void {
    if (authenticatedUserHasAnyReportPermission($pdo, $user, $permissions)) return;
    respondError('Akun tidak memiliki izin laporan yang diminta', 403);
}

// Hak pembayaran berdiri sendiri. Role lama mewarisi hak setara dari modul
// faktur satu kali saja, supaya hak yang dicabut tidak muncul lagi.
function grantInitialPaymentPermissions(PDO $pdo): void {
    if (!$pdo->query("SHOW TABLES LIKE 'roles'")->fetch()) return;
    $marker = 'payment_permission_inherit_v1';
    $pdo->exec("CREATE TABLE IF NOT EXISTS app_schema_migrations (migration_key VARCHAR(100) NOT NULL PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $check = $pdo->prepare('SELECT COUNT(*) FROM app_schema_migrations WHERE migration_key=?');
    $check->execute([$marker]);
    if ((int)$check->fetchColumn() > 0) return;
    $update = $pdo->prepare('UPDATE roles SET permissions=? WHERE id=?');
    foreach (inheritedPaymentPermissions($pdo->query('SELECT id,code,name,permissions FROM roles')->fetchAll()) as $roleId => $permissions) {
        $update->execute([json_encode($permissions), $roleId]);
    }
    $pdo->prepare('INSERT IGNORE INTO app_schema_migrations(migration_key) VALUES(?)')->execute([$marker]);
}

function grantInitialReportPermissions(PDO $pdo): void {
    if (!$pdo->query("SHOW TABLES LIKE 'roles'")->fetch()) return;
    $marker = 'api_support_20261124_report_permissions_v1';
    $pdo->exec("CREATE TABLE IF NOT EXISTS app_schema_migrations (migration_key VARCHAR(100) NOT NULL PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->beginTransaction();
    try {
        $check = $pdo->prepare('SELECT migration_key FROM app_schema_migrations WHERE migration_key=? FOR UPDATE');
        $check->execute([$marker]);
        if ($check->fetchColumn() !== false) { $pdo->commit(); return; }
        $all = ['report:workorders','report:sales','report:purchases','report:inventory','report:stock_card','report:stock_movements','report:stock_opname','report:financial','report:performance','report:audit'];
        $rows = $pdo->query('SELECT id,permissions FROM roles FOR UPDATE')->fetchAll();
        $update = $pdo->prepare('UPDATE roles SET permissions=? WHERE id=?');
        foreach ($rows as $row) {
            $permissions = json_decode((string)($row['permissions'] ?? '[]'), true);
            if (!is_array($permissions) || !in_array('report:view', $permissions, true)) continue;
            $next = array_values(array_unique(array_merge($permissions, $all)));
            if ($next !== $permissions) $update->execute([json_encode($next), $row['id']]);
        }
        $pdo->prepare('INSERT INTO app_schema_migrations (migration_key) VALUES (?)')->execute([$marker]);
        $pdo->commit();
    } catch (Throwable $error) { if ($pdo->inTransaction()) $pdo->rollBack(); throw $error; }
}

function getAccessibleBranchIds(PDO $pdo, array $user): array {
    if (!empty($user['is_owner']) || authenticatedUserHasPermission($pdo, $user, 'all_branches')) {
        return array_map('strval', array_column($pdo->query("SELECT id FROM branches ORDER BY id")->fetchAll(), 'id'));
    }

    $ids = getUserBranchIds($pdo, (string)$user['id']);
    if (isset($user['branch_id']) && (string)$user['branch_id'] !== '') $ids[] = (string)$user['branch_id'];
    return array_values(array_unique(array_filter(array_map('strval', $ids), static fn(string $id): bool => $id !== '')));
}

function requireAccessibleBranch(PDO $pdo, array $user, ?string $branchId): void {
    if ($branchId === null || $branchId === '') respondError('Cabang wajib dipilih', 422);
    if (!in_array($branchId, getAccessibleBranchIds($pdo, $user), true)) {
        respondError('Akun tidak memiliki akses ke cabang tersebut', 403);
    }
}

function assertAccessibleBranch(PDO $pdo, array $user, ?string $branchId): void {
    if ($branchId === null || $branchId === '') throw new InvalidArgumentException('Cabang wajib dipilih');
    if (!in_array($branchId, getAccessibleBranchIds($pdo, $user), true)) {
        throw new DomainException('Akun tidak memiliki akses ke cabang tersebut', 403);
    }
}

function transactionExceptionStatus(Throwable $error, int $fallback): int {
    return in_array($error->getCode(), [403,404,409], true) ? $error->getCode() : $fallback;
}

/**
 * Transaksi baru maupun perubahan transaksi hanya boleh menyentuh cabang aktif.
 * Data historis pada cabang nonaktif tetap dapat dibaca oleh endpoint GET.
 */
function assertActiveBranch(PDO $pdo, ?string $branchId): void {
    $branchId = trim((string)$branchId);
    if ($branchId === '') throw new InvalidArgumentException('Cabang wajib dipilih.');
    $stmt = $pdo->prepare('SELECT is_active FROM branches WHERE id=? LIMIT 1');
    $stmt->execute([$branchId]);
    $isActive = $stmt->fetchColumn();
    if ($isActive === false) throw new InvalidArgumentException('Cabang tidak ditemukan.');
    if (!(bool)$isActive) throw new DomainException('Cabang sudah nonaktif dan tidak dapat dipakai untuk transaksi.');
}

function requestIp(): string {
    return substr((string)($_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
}

function requestUserAgent(): string {
    return substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255);
}

function writeLoginAudit(PDO $pdo, ?string $userId, string $username, string $event, string $notes = ''): void {
    $pdo->prepare("INSERT INTO login_audit_logs(user_id,username,event_type,ip_address,user_agent,notes) VALUES(?,?,?,?,?,?)")
        ->execute([$userId,$username,$event,requestIp(),requestUserAgent(),substr($notes,0,255)]);
}

function requireOwner(PDO $pdo): array {
    $user = requireAuthenticatedUser($pdo);
    if (!(bool)($user['is_owner'] ?? false)) respondError('Hanya Owner yang dapat mengatur Integrasi AI', 403);
    return $user;
}

function getUserBranchIds(PDO $pdo, string $userId): array {
    $stmt = $pdo->prepare("SELECT branch_id FROM user_branch_access WHERE user_id = ? ORDER BY branch_id");
    $stmt->execute([$userId]);
    return array_column($stmt->fetchAll(), 'branch_id');
}

function defaultWarehouseId(PDO $pdo, string $branchId): string {
    $stmt = $pdo->prepare("SELECT id FROM warehouses WHERE branch_id = ? AND is_default = 1 AND is_active = 1 LIMIT 1");
    $stmt->execute([$branchId]);
    $id = $stmt->fetchColumn();
    if (!$id) throw new Exception("Gudang utama cabang {$branchId} tidak ditemukan");
    return (string)$id;
}

function aiEncryptionKey(): string {
    return hash('sha256', DB_PASS . '|dokter-ac-mobil|ai', true);
}

function encryptSecret(string $value): string {
    $iv = random_bytes(16);
    $encrypted = openssl_encrypt($value, 'AES-256-CBC', aiEncryptionKey(), OPENSSL_RAW_DATA, $iv);
    if ($encrypted === false) throw new Exception('Gagal mengenkripsi API Key');
    return base64_encode($iv . $encrypted);
}

function decryptSecret(string $value): string {
    $raw = base64_decode($value, true);
    if ($raw === false || strlen($raw) <= 16) throw new Exception('Data API Key tidak valid');
    $decrypted = openssl_decrypt(substr($raw, 16), 'AES-256-CBC', aiEncryptionKey(), OPENSSL_RAW_DATA, substr($raw, 0, 16));
    if ($decrypted === false) throw new Exception('Gagal membaca API Key');
    return $decrypted;
}

if (!function_exists('nextDocumentNumber')) {
    function nextDocumentNumber(PDO $pdo, string $type, string $branchId, ?string $date = null): string {
        $date = $date ?: date('Y-m-d');
        $prefix = $type === 'work_order' ? 'WO-' : 'INV-';
        $branchCodes = ['BR-001' => 'D', 'BR-002' => 'C', 'BR-003' => 'M'];
        $digits = 3;

        $settingsTable = $pdo->query("SHOW TABLES LIKE 'app_settings'")->fetch();
        if ($settingsTable) {
            $row = $pdo->query("SELECT settings_json FROM app_settings WHERE id = 1")->fetch();
            $settings = $row ? json_decode($row['settings_json'], true) : null;
            if (is_array($settings)) {
                $branchCodes = $settings['branchDocumentCodes'] ?? $branchCodes;
                $documents = $settings['documents'] ?? [];
                $prefix = $type === 'work_order'
                    ? ($documents['workOrderPrefix'] ?? $prefix)
                    : ($documents['invoicePrefix'] ?? $prefix);
                $digits = max(3, min(6, (int)($documents['sequenceDigits'] ?? 3)));
            }
        }

        $sequenceDate = $type === 'sales_invoice' ? date('Y-01-01', strtotime($date)) : $date;
        $increment = $pdo->prepare("
            INSERT INTO document_sequences (document_type, branch_id, sequence_date, last_sequence)
            VALUES (?, ?, ?, 1)
            ON DUPLICATE KEY UPDATE last_sequence = last_sequence + 1
        ");
        $increment->execute([$type, $branchId, $sequenceDate]);

        $select = $pdo->prepare("
            SELECT last_sequence FROM document_sequences
            WHERE document_type = ? AND branch_id = ? AND sequence_date = ?
        ");
        $select->execute([$type, $branchId, $sequenceDate]);
        $sequence = (int)$select->fetchColumn();

        $dateCode = date('ymd', strtotime($date));
        $branchCode = strtoupper($branchCodes[$branchId] ?? 'X');
        if ($type === 'sales_invoice') {
            $branchNumbers = ['BR-001' => '3', 'BR-002' => '2', 'BR-003' => '1'];
            return $branchCode . date('y', strtotime($date)) . ($branchNumbers[$branchId] ?? '0')
                . str_pad((string)$sequence, 3, '0', STR_PAD_LEFT);
        }
        return $prefix . $branchCode . $dateCode . str_pad((string)$sequence, $digits, '0', STR_PAD_LEFT);
    }
}

if (!function_exists('nextGoodsReceiptNumber')) {
    /**
     * Mengambil nomor antrian penerimaan secara atomik per cabang dan tahun.
     * Wajib dipanggil di dalam transaction aktif agar kunci baris bertahan
     * sampai header, rincian, dan jurnal stok berhasil disimpan bersama-sama.
     */
    function nextGoodsReceiptNumber(PDO $pdo, string $branchId, string $date): string {
        $date = trim($date);
        $parsedDate = DateTimeImmutable::createFromFormat('!Y-m-d', $date);
        $dateErrors = DateTimeImmutable::getLastErrors();
        if (!$parsedDate || ($dateErrors !== false && ($dateErrors['warning_count'] > 0 || $dateErrors['error_count'] > 0))
            || $parsedDate->format('Y-m-d') !== $date) {
            throw new InvalidArgumentException('Tanggal penerimaan tidak valid');
        }

        $year = (int)$parsedDate->format('Y');
        $branchLetter = goodsReceiptBranchLetter($branchId, branchDocumentCodesForNumbering($pdo));
        $prefix = 'GR-' . $branchLetter . '-' . $year . '-';

        $pdo->prepare("INSERT IGNORE INTO goods_receipt_sequences(branch_id,receipt_year,last_number) VALUES(?,?,0)")
            ->execute([$branchId, $year]);
        $lock = $pdo->prepare("SELECT last_number FROM goods_receipt_sequences WHERE branch_id=? AND receipt_year=? FOR UPDATE");
        $lock->execute([$branchId, $year]);
        $stored = (int)$lock->fetchColumn();

        // Data lama atau dokumen yang pernah dihapus dapat membuat urutan
        // berlubang. Nomor berikutnya selalu melanjutkan suffix terbesar.
        $suffixStart = strlen($prefix) + 1;
        $maxStmt = $pdo->prepare("SELECT COALESCE(MAX(CAST(SUBSTRING(receipt_number, {$suffixStart}) AS UNSIGNED)),0)
            FROM goods_receipts WHERE branch_id=? AND receipt_number LIKE ?");
        $maxStmt->execute([$branchId, $prefix . '%']);
        $next = max($stored, (int)$maxStmt->fetchColumn()) + 1;

        $exists = $pdo->prepare("SELECT 1 FROM goods_receipts WHERE receipt_number=? LIMIT 1");
        do {
            $number = $prefix . str_pad((string)$next, 4, '0', STR_PAD_LEFT);
            $exists->execute([$number]);
            if ($exists->fetchColumn()) $next++;
            else break;
        } while (true);

        $pdo->prepare("UPDATE goods_receipt_sequences SET last_number=? WHERE branch_id=? AND receipt_year=?")
            ->execute([$next, $branchId, $year]);
        return $number;
    }
}

if (!function_exists('nextCustomerPaymentNumber')) {
    function nextCustomerPaymentNumber(PDO $pdo, string $branchId, string $branchCode, string $date): string {
        $period = date('ym', strtotime($date));
        $code = strtoupper(substr(trim($branchCode) ?: 'P', 0, 1));
        $prefix = 'PAY-' . $code . $period;

        // Kunci satu baris urutan per cabang/periode agar dua kasir tidak memperoleh
        // nomor yang sama. Nomor lama tetap diperiksa karena data migrasi atau nomor
        // yang pernah dibuat sebelum tabel sequence tersedia dapat lebih besar.
        $pdo->prepare("INSERT IGNORE INTO customer_payment_sequences(branch_id,period,last_number) VALUES(?,?,0)")
            ->execute([$branchId, $period]);
        $lock = $pdo->prepare("SELECT last_number FROM customer_payment_sequences WHERE branch_id=? AND period=? FOR UPDATE");
        $lock->execute([$branchId, $period]);
        $stored = (int)$lock->fetchColumn();

        $suffixStart = strlen($prefix) + 1;
        $maxStmt = $pdo->prepare("SELECT COALESCE(MAX(CAST(SUBSTRING(payment_number, {$suffixStart}) AS UNSIGNED)),0)
            FROM customer_payments WHERE payment_number LIKE ?");
        $maxStmt->execute([$prefix . '%']);
        $next = max($stored, (int)$maxStmt->fetchColumn()) + 1;

        $exists = $pdo->prepare("SELECT 1 FROM customer_payments WHERE payment_number=? LIMIT 1");
        do {
            $number = $prefix . str_pad((string)$next, 3, '0', STR_PAD_LEFT);
            $exists->execute([$number]);
            if ($exists->fetchColumn()) $next++;
            else break;
        } while (true);

        $pdo->prepare("UPDATE customer_payment_sequences SET last_number=? WHERE branch_id=? AND period=?")
            ->execute([$next, $branchId, $period]);
        return $number;
    }
}

if (!function_exists('recalculateCustomerPaymentSummaries')) {
    function recalculateCustomerPaymentSummaries(PDO $pdo): void {
        if (!$pdo->query("SHOW TABLES LIKE 'sales_invoices'")->fetch()
            || !$pdo->query("SHOW TABLES LIKE 'customer_payments'")->fetch()) return;

        $pdo->exec("UPDATE sales_invoices i
            LEFT JOIN (
                SELECT invoice_id,COALESCE(SUM(amount),0) paid,MAX(date) latest_date,
                       COUNT(DISTINCT payment_method) method_count,
                       SUBSTRING_INDEX(GROUP_CONCAT(payment_method ORDER BY date DESC,created_at DESC,id DESC),',',1) latest_method
                FROM customer_payments GROUP BY invoice_id
            ) ledger ON ledger.invoice_id=i.id
            SET i.payment=LEAST(i.total,COALESCE(ledger.paid,0)),
                i.payment_date=ledger.latest_date,
                i.payment_method=CASE
                    WHEN COALESCE(ledger.method_count,0)=0 THEN 'Tunai'
                    WHEN COALESCE(ledger.method_count,0)>1 THEN 'Campuran'
                    WHEN ledger.latest_method='Tunai' THEN 'Tunai'
                    ELSE 'Transfer' END,
                i.status=CASE WHEN COALESCE(ledger.paid,0)>=i.total AND i.total>0 THEN 'Lunas' ELSE 'Belum Lunas' END");
    }
}

if (!function_exists('reconcileCustomerPaymentLedger')) {
    /** Summary fields are projections; legacy conversion runs only in the versioned bootstrap. */
    function reconcileCustomerPaymentLedger(PDO $pdo): void {
        recalculateCustomerPaymentSummaries($pdo);
    }
}

function migrateLegacyCustomerPaymentLedger(PDO $pdo): void {
    if (!$pdo->query("SHOW TABLES LIKE 'sales_invoices'")->fetch()
        || !$pdo->query("SHOW TABLES LIKE 'customer_payments'")->fetch()) return;
    $invoices = $pdo->query("SELECT i.id,i.invoice_number,i.date,i.payment_date,i.payment,i.payment_method,i.branch_id,
            COALESCE((SELECT SUM(p.amount) FROM customer_payments p WHERE p.invoice_id=i.id),0) ledger_paid
        FROM sales_invoices i WHERE i.payment>0 FOR UPDATE")->fetchAll();
    $accountStmt = $pdo->prepare("SELECT CASE WHEN ?='Tunai' THEN s.cash_account_id ELSE s.bank_account_id END
        FROM branch_account_settings s WHERE s.branch_id=? LIMIT 1");
    $accountInfo = $pdo->prepare("SELECT id,name FROM cash_accounts WHERE id=? LIMIT 1");
    $exists = $pdo->prepare('SELECT 1 FROM customer_payments WHERE id=? OR (invoice_id=? AND notes=?) LIMIT 1');
    $insert = $pdo->prepare("INSERT INTO customer_payments
        (id,payment_number,invoice_id,date,amount,payment_method,account_id,account_name,notes,branch_id,created_by_name)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)");
    foreach ($invoices as $invoice) {
        $difference = round((float)$invoice['payment'] - (float)$invoice['ledger_paid'], 2);
        if ($difference <= 0) continue;
        $method = (string)($invoice['payment_method'] ?? 'Tunai');
        $method = $method === 'Tunai' ? 'Tunai' : 'Transfer';
        $legacyId = 'legacy-' . substr(hash('sha256', (string)$invoice['id']), 0, 32);
        $exists->execute([$legacyId, $invoice['id'], 'Migrasi pembayaran faktur lama']);
        if ($exists->fetchColumn()) continue;
        $accountStmt->execute([$method, $invoice['branch_id']]);
        $accountId = (string)($accountStmt->fetchColumn() ?: '');
        $accountName = null;
        if ($accountId !== '') {
            $accountInfo->execute([$accountId]);
            $account = $accountInfo->fetch();
            $accountName = $account['name'] ?? null;
        }
        $paymentNumber = 'PAY-MIG-' . substr(strtoupper((string)$invoice['id']), 0, 24);
        $insert->execute([$legacyId,$paymentNumber,$invoice['id'],($invoice['payment_date'] ?: $invoice['date']),$difference,$method,$accountId ?: null,$accountName,'Migrasi pembayaran faktur lama',$invoice['branch_id'],'Migrasi Sistem']);
    }

    $paymentRows = $pdo->query("SELECT p.*,i.invoice_number,i.branch_id invoice_branch_id
        FROM customer_payments p JOIN sales_invoices i ON i.id=p.invoice_id
        WHERE p.amount>0 FOR UPDATE")->fetchAll();
    foreach ($paymentRows as $payment) {
        if (trim((string)($payment['account_id'] ?? '')) === '') {
            throw new RuntimeException('Pembayaran '.$payment['payment_number'].' belum memiliki akun kas/bank yang valid. Lengkapi mapping akun sebelum migrasi dilanjutkan.');
        }
        postCustomerPaymentJournal(
            $pdo,
            ['id'=>$payment['id'],'payment_number'=>$payment['payment_number'],'invoice_id'=>$payment['invoice_id'],'date'=>$payment['date'],'amount'=>$payment['amount'],'account_id'=>$payment['account_id'],'branch_id'=>$payment['invoice_branch_id']],
            ['invoice_number'=>$payment['invoice_number']],
            ['id'=>$payment['created_by'] ?? null]
        );
    }

    $invoiceJournals = $pdo->query("SELECT i.id,i.total,i.branch_id,jp.journal_id
        FROM sales_invoices i JOIN journal_postings jp
          ON jp.source_type='sales_invoice' AND jp.source_id=i.id AND jp.posting_key='SALES_REVENUE'
        JOIN journal_entries je ON je.id=jp.journal_id AND je.status='Posted'
        FOR UPDATE")->fetchAll();
    $receivableByBranch = [];
    $cashIdsByBranch = [];
    foreach ($invoiceJournals as $invoice) {
        $branchId=(string)$invoice['branch_id'];
        if (!isset($receivableByBranch[$branchId])) {
            $settings=$pdo->prepare('SELECT cash_account_id,bank_account_id FROM branch_account_settings WHERE branch_id=?');
            $settings->execute([$branchId]);$settings=$settings->fetch()?:[];
            $defaults=getDefaultAccountSettings($pdo,$branchId);
            $receivableByBranch[$branchId]=(string)($defaults['receivableCoaId']??'');
            $accountIds=array_values(array_filter([(string)($settings['cash_account_id']??''),(string)($settings['bank_account_id']??'')]));
            $cashIds=[];
            if ($accountIds) {
                $marks=implode(',',array_fill(0,count($accountIds),'?'));
                $stmt=$pdo->prepare("SELECT ledger_account_id FROM cash_accounts WHERE id IN ($marks) AND ledger_account_id IS NOT NULL");$stmt->execute($accountIds);
                $cashIds=array_values(array_filter(array_map('strval',$stmt->fetchAll(PDO::FETCH_COLUMN))));
            }
            $cashIdsByBranch[$branchId]=$cashIds;
        }
        $receivable=$receivableByBranch[$branchId];$cashIds=$cashIdsByBranch[$branchId];
        if ($receivable==='' || !$cashIds) continue;
        $marks=implode(',',array_fill(0,count($cashIds),'?'));
        $pdo->prepare("DELETE FROM journal_lines WHERE journal_id=? AND account_id IN ($marks)")->execute(array_merge([(string)$invoice['journal_id']],$cashIds));
        $pdo->prepare('DELETE FROM journal_lines WHERE journal_id=? AND account_id=?')->execute([(string)$invoice['journal_id'],$receivable]);
        $pdo->prepare('INSERT INTO journal_lines(id,journal_id,account_id,debit,credit,memo) VALUES(?,?,?,?,?,?)')
            ->execute([generateId(),$invoice['journal_id'],$receivable,(float)$invoice['total'],0,'Piutang faktur '.$invoice['id']]);
    }
    recalculateCustomerPaymentSummaries($pdo);
}

function postCustomerPaymentJournal(PDO $pdo, array $payment, array $invoice, array $user): void {
    $check=$pdo->prepare('SELECT journal_id FROM journal_postings WHERE source_type=? AND source_id=? AND posting_key=? LIMIT 1');
    $check->execute(['customer_payment',$payment['id'],'PAYMENT']);
    if($check->fetchColumn())return;
    $accountDefaults=getDefaultAccountSettings($pdo,(string)$payment['branch_id']);
    $receivable=(string)($accountDefaults['receivableCoaId']??'');
    $cashAccount=requireCashLedgerAccount($pdo,(string)$payment['account_id']);
    if($receivable===''||$cashAccount==='')throw new InvalidArgumentException('Mapping akun piutang atau akun penerimaan belum lengkap');
    validatePaymentCounterAccount($pdo,$receivable,'Asset',$cashAccount);
    $journalId=generateId();$userId=$user['id']??null;$number=$payment['payment_number'];
    $pdo->prepare("INSERT INTO journal_entries(id,entry_date,entry_number,description,branch_id,source_type,source_id,party_type,party_id,posted,status,created_by,posted_by,posted_at) VALUES(?,?,?,?,?,?,?,?,?,1,'Posted',?,?,NOW())")
        ->execute([$journalId,$payment['date'],$number,'Pembayaran '.$payment['payment_number'],$payment['branch_id'],'customer_payment',$payment['id'],'customer',(string)($invoice['customer_id'] ?? ''),$userId,$userId]);
    $line=$pdo->prepare('INSERT INTO journal_lines(id,journal_id,account_id,debit,credit,memo) VALUES(?,?,?,?,?,?)');
    $line->execute([generateId(),$journalId,$cashAccount,$payment['amount'],0,'Pembayaran '.$payment['payment_number']]);
    $line->execute([generateId(),$journalId,$receivable,0,$payment['amount'],'Pelunasan faktur '.$invoice['invoice_number']]);
    $pdo->prepare("INSERT INTO journal_postings(id,journal_id,source_type,source_id,posting_key,status) VALUES(?,?,?,?,?,'Posted')")
        ->execute([generateId(),$journalId,'customer_payment',$payment['id'],'PAYMENT']);
}

function migrateJournalPartyReferences(PDO $pdo): void {
    $updates = [
        "UPDATE journal_entries j JOIN sales_invoices s ON s.id=j.source_id SET j.party_type='customer',j.party_id=s.customer_id WHERE j.source_type='sales_invoice' AND (j.party_id IS NULL OR j.party_id='') AND s.customer_id IS NOT NULL AND s.customer_id<>''",
        "UPDATE journal_entries j JOIN customer_payments p ON p.id=j.source_id JOIN sales_invoices s ON s.id=p.invoice_id SET j.party_type='customer',j.party_id=s.customer_id WHERE j.source_type='customer_payment' AND (j.party_id IS NULL OR j.party_id='') AND s.customer_id IS NOT NULL AND s.customer_id<>''",
        "UPDATE journal_entries j JOIN purchase_invoices p ON p.id=j.source_id SET j.party_type='supplier',j.party_id=p.supplier_id WHERE j.source_type='purchase_invoice' AND (j.party_id IS NULL OR j.party_id='') AND p.supplier_id IS NOT NULL AND p.supplier_id<>''",
        "UPDATE journal_entries j JOIN purchase_payments pp ON pp.id=j.source_id JOIN purchase_invoices p ON p.id=pp.invoice_id SET j.party_type='supplier',j.party_id=p.supplier_id WHERE j.source_type='supplier_payment' AND (j.party_id IS NULL OR j.party_id='') AND p.supplier_id IS NOT NULL AND p.supplier_id<>''",
    ];
    foreach ($updates as $sql) $pdo->exec($sql);
}

if (!function_exists('adjustBranchStock')) {
    function adjustBranchStock(PDO $pdo, string $branchId, string $itemId, int $delta): void {
        $itemStmt = $pdo->prepare("SELECT type FROM items WHERE id = ?");
        $itemStmt->execute([$itemId]);
        $item = $itemStmt->fetch();
        if (!$item || $item['type'] !== 'Persediaan') return;
        $warehouseId = defaultWarehouseId($pdo, $branchId);

        $warehouseCurrent = $pdo->prepare("
            SELECT quantity FROM warehouse_stocks
            WHERE warehouse_id = ? AND item_id = ? FOR UPDATE
        ");
        $warehouseCurrent->execute([$warehouseId, $itemId]);
        $warehouseQty = $warehouseCurrent->fetchColumn();
        if ($delta < 0 && (($warehouseQty === false ? 0 : (int)$warehouseQty) + $delta < 0)) {
            throw new Exception("Stok item {$itemId} di gudang utama cabang {$branchId} tidak mencukupi");
        }
        $warehouseUpsert = $pdo->prepare("
            INSERT INTO warehouse_stocks (warehouse_id, item_id, quantity, reserved_quantity, stock_version)
            VALUES (?, ?, ?, 0, 1)
            ON DUPLICATE KEY UPDATE quantity = GREATEST(0, quantity + VALUES(quantity)), stock_version = stock_version + 1
        ");
        $warehouseUpsert->execute([$warehouseId, $itemId, $delta]);

        $currentStmt = $pdo->prepare("
            SELECT stock, sellable_stock FROM branch_item_stocks
            WHERE branch_id = ? AND item_id = ? FOR UPDATE
        ");
        $currentStmt->execute([$branchId, $itemId]);
        $current = $currentStmt->fetch();

        if ($delta < 0 && (!$current ||
            (int)$current['stock'] + $delta < 0 ||
            (int)$current['sellable_stock'] + $delta < 0)) {
            throw new Exception("Stok item {$itemId} di cabang {$branchId} tidak mencukupi");
        }

        if ($delta >= 0) {
            $stmt = $pdo->prepare("
                INSERT INTO branch_item_stocks (branch_id, item_id, stock, sellable_stock)
                VALUES (?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                    stock = GREATEST(0, stock + VALUES(stock)),
                    sellable_stock = GREATEST(0, sellable_stock + VALUES(sellable_stock))
            ");
            $stmt->execute([$branchId, $itemId, $delta, $delta]);
        } else {
            $stmt = $pdo->prepare("
                UPDATE branch_item_stocks
                SET stock = GREATEST(0, stock + ?),
                    sellable_stock = GREATEST(0, sellable_stock + ?)
                WHERE branch_id = ? AND item_id = ?
            ");
            $stmt->execute([$delta, $delta, $branchId, $itemId]);
        }

        $sync = $pdo->prepare("
            UPDATE items i
            JOIN branch_item_stocks s
              ON s.item_id COLLATE utf8mb4_unicode_ci = i.id COLLATE utf8mb4_unicode_ci
             AND s.branch_id COLLATE utf8mb4_unicode_ci = i.branch_id COLLATE utf8mb4_unicode_ci
            SET i.stock = s.stock, i.sellable_stock = s.sellable_stock
            WHERE i.id = ? AND i.branch_id = ?
        ");
        $sync->execute([$itemId, $branchId]);
    }
}

/**
 * Terapkan mutasi stok penjualan tanpa memblokir transaksi.
 * Saldo boleh negatif dan akan dipulihkan oleh penerimaan atau penyesuaian stok.
 */
function isBackdateReasonRequired(PDO $pdo): bool {
    try {
        $row = $pdo->query("SELECT settings_json FROM app_settings WHERE id = 1")->fetch();
        if (!$row) return true;
        $settings = json_decode($row['settings_json'], true);
        return ($settings['security']['requireBackdateReason'] ?? true) !== false;
    } catch (Throwable $e) {
        return true;
    }
}

/**
 * Akun jurnal utama tetap memiliki default global untuk kompatibilitas data lama.
 * Mapping cabang menjadi prioritas untuk akun yang memang mengikuti cabang.
 */
function getDefaultAccountSettings(PDO $pdo, ?string $branchId = null): array {
    $global = [];
    try {
        $row = $pdo->query("SELECT settings_json FROM app_settings WHERE id=1")->fetch();
        $settings = $row ? json_decode((string)$row['settings_json'], true) : [];
        if (is_array($settings['defaultAccounts'] ?? null)) $global = $settings['defaultAccounts'];
    } catch (Throwable $e) {
        $global = [];
    }
    if ($branchId === null || $branchId === '') return $global;
    // SELECT * supaya kolom akun cabang yang baru tidak wajib ada di skema lama.
    $stmt = $pdo->prepare('SELECT * FROM branch_account_settings WHERE branch_id=?');
    $stmt->execute([$branchId]);
    $legacy = $stmt->fetch() ?: [];
    // Akun bersama: default global menang, nilai cabang hanya mengisi yang kosong.
    $fallback = [
        'receivableCoaId' => $legacy['receivable_coa_id'] ?? null,
        'serviceRevenueCoaId' => $legacy['service_revenue_coa_id'] ?? null,
        'goodsRevenueCoaId' => $legacy['goods_revenue_coa_id'] ?? null,
        'inventoryCoaId' => $legacy['inventory_coa_id'] ?? null,
    ];
    foreach ($fallback as $key => $value) {
        if (($global[$key] ?? '') === '' && $value) $global[$key] = $value;
    }
    // Akun per cabang: nilai cabang menang atas default global, lalu kode fallback.
    foreach (BRANCH_COA_FIELDS as $key => $field) {
        $value = trim((string)($legacy[$field['column']] ?? ''));
        if ($value !== '') $global[$key] = $value;
    }
    return $global;
}

function resolveDefaultCoaId(PDO $pdo, array $settings, string $key, string $fallbackCode = ''): string {
    $configured = trim((string)($settings[$key] ?? ''));
    if ($configured !== '') {
        $stmt = $pdo->prepare('SELECT id FROM chart_of_accounts WHERE id=? AND is_active=1 LIMIT 1');
        $stmt->execute([$configured]);
        if ($stmt->fetchColumn()) return $configured;
    }
    if ($fallbackCode === '') return '';
    $stmt = $pdo->prepare('SELECT id FROM chart_of_accounts WHERE code=? AND is_active=1 LIMIT 1');
    $stmt->execute([$fallbackCode]);
    return (string)($stmt->fetchColumn() ?: '');
}

function postOperationalJournal(
    PDO $pdo,
    string $date,
    string $description,
    ?string $branchId,
    string $sourceType,
    string $sourceId,
    string $postingKey,
    array $lines,
    ?string $userId = null
): string {
    $existing = $pdo->prepare('SELECT journal_id FROM journal_postings WHERE source_type=? AND source_id=? AND posting_key=? LIMIT 1 FOR UPDATE');
    $existing->execute([$sourceType, $sourceId, $postingKey]);
    $journalId = $existing->fetchColumn();
    if ($journalId) return (string)$journalId;
    $clean = [];
    $debit = 0.0;
    $credit = 0.0;
    foreach ($lines as $line) {
        $accountId = trim((string)($line[0] ?? ''));
        $dr = round((float)($line[1] ?? 0), 2);
        $cr = round((float)($line[2] ?? 0), 2);
        if ($accountId === '' || ($dr <= 0 && $cr <= 0)) continue;
        if ($dr > 0 && $cr > 0) throw new InvalidArgumentException('Satu baris jurnal tidak boleh berisi debit dan kredit sekaligus');
        $clean[] = [$accountId, $dr, $cr, (string)($line[3] ?? $description)];
        $debit += $dr;
        $credit += $cr;
    }
    if (!$clean || round($debit, 2) !== round($credit, 2)) {
        throw new InvalidArgumentException('Jurnal '.$description.' tidak seimbang atau akun belum lengkap');
    }
    $journalId = generateId();
    $entryNumber = 'JRN-'.date('ymdHis', strtotime($date)).'-'.strtoupper(substr($journalId, -6));
    [$partyType, $partyId] = resolveJournalParty($pdo, $sourceType, $sourceId);
    $pdo->prepare("INSERT INTO journal_entries(id,entry_date,entry_number,description,branch_id,source_type,source_id,party_type,party_id,posted,status,created_by,posted_by,posted_at) VALUES(?,?,?,?,?,?,?,?,?,1,'Posted',?,?,NOW())")
        ->execute([$journalId,$date,$entryNumber,$description,$branchId === '' ? null : $branchId,$sourceType,$sourceId,$partyType,$partyId,$userId,$userId]);
    $insert = $pdo->prepare('INSERT INTO journal_lines(id,journal_id,account_id,debit,credit,memo) VALUES(?,?,?,?,?,?)');
    foreach ($clean as [$accountId,$dr,$cr,$memo]) $insert->execute([generateId(),$journalId,$accountId,$dr,$cr,$memo]);
    $pdo->prepare("INSERT INTO journal_postings(id,journal_id,source_type,source_id,posting_key,status) VALUES(?,?,?,?,?,'Posted')")
        ->execute([generateId(),$journalId,$sourceType,$sourceId,$postingKey]);
    return $journalId;
}

function resolveJournalParty(PDO $pdo, string $sourceType, ?string $sourceId): array {
    if (!$sourceId) return [null, null];
    if ($sourceType === 'sales_invoice') {
        $stmt = $pdo->prepare('SELECT customer_id FROM sales_invoices WHERE id=? LIMIT 1');
        $stmt->execute([$sourceId]);
        $id = (string)($stmt->fetchColumn() ?: '');
        return $id !== '' ? ['customer', $id] : [null, null];
    }
    if ($sourceType === 'customer_payment') {
        $stmt = $pdo->prepare('SELECT s.customer_id FROM customer_payments p JOIN sales_invoices s ON s.id=p.invoice_id WHERE p.id=? LIMIT 1');
        $stmt->execute([$sourceId]);
        $id = (string)($stmt->fetchColumn() ?: '');
        return $id !== '' ? ['customer', $id] : [null, null];
    }
    if ($sourceType === 'purchase_invoice') {
        $stmt = $pdo->prepare('SELECT supplier_id FROM purchase_invoices WHERE id=? LIMIT 1');
        $stmt->execute([$sourceId]);
        $id = (string)($stmt->fetchColumn() ?: '');
        return $id !== '' ? ['supplier', $id] : [null, null];
    }
    if ($sourceType === 'supplier_payment') {
        $stmt = $pdo->prepare('SELECT p.supplier_id FROM purchase_payments pp JOIN purchase_invoices p ON p.id=pp.invoice_id WHERE pp.id=? LIMIT 1');
        $stmt->execute([$sourceId]);
        $id = (string)($stmt->fetchColumn() ?: '');
        return $id !== '' ? ['supplier', $id] : [null, null];
    }
    return [null, null];
}

function deleteOperationalJournal(PDO $pdo, string $sourceType, string $sourceId, string $postingKey): void {
    $stmt = $pdo->prepare('SELECT journal_id FROM journal_postings WHERE source_type=? AND source_id=? AND posting_key=? FOR UPDATE');
    $stmt->execute([$sourceType,$sourceId,$postingKey]);
    $journalId = $stmt->fetchColumn();
    if (!$journalId) return;
    $pdo->prepare('DELETE FROM journal_lines WHERE journal_id=?')->execute([$journalId]);
    $pdo->prepare('DELETE FROM journal_postings WHERE journal_id=?')->execute([$journalId]);
    $pdo->prepare('DELETE FROM journal_entries WHERE id=?')->execute([$journalId]);
}

function estimateInventoryUnitCost(PDO $pdo, string $itemId, string $warehouseId, string $date): float {
    $history = inventoryAverageForItem($pdo, $itemId, $date);
    $cost = (float)($history['averageCost'] ?? $history['defaultCost'] ?? 0);
    if ($cost > 0) return $cost;

    // HPP is global per item. If a historical date has no positive movement
    // yet, reuse the latest positive HPP recorded for the item in any warehouse
    // instead of incorrectly treating the selected warehouse as incomplete.
    $fallback = $pdo->prepare("SELECT unit_cost
        FROM stock_movements
        WHERE item_id=? AND is_voided=0 AND unit_cost>0
        ORDER BY COALESCE(occurred_at,created_at) DESC,movement_sequence DESC
        LIMIT 1");
    $fallback->execute([$itemId]);
    $latest = (float)($fallback->fetchColumn() ?: 0);
    return $latest > 0 ? $latest : (float)($history['defaultCost'] ?? 0);
}

function requireUserPermission(PDO $pdo, string $permission): array {
    $user = requireAuthenticatedUser($pdo);
    if (!authenticatedUserHasPermission($pdo, $user, $permission)) {
        $labels = [
            'wo:create' => 'Buat WO', 'invoice:create' => 'Buat Faktur',
            'wo:backdate' => 'Input WO Tanggal Mundur',
            'invoice:backdate' => 'Input Faktur Tanggal Mundur',
            'payment:backdate' => 'Input Pembayaran Tanggal Mundur',
            'payment:view' => 'Lihat Pembayaran', 'payment:create' => 'Buat Pembayaran',
            'payment:edit' => 'Edit Pembayaran', 'payment:delete' => 'Hapus Pembayaran',
        ];
        respondError('Akun tidak memiliki izin ' . ($labels[$permission] ?? $permission), 403);
    }
    return $user;
}

function adjustBranchStockAllowNegative(PDO $pdo, string $branchId, string $itemId, int $delta): void {
    $itemStmt = $pdo->prepare("SELECT type FROM items WHERE id = ?");
    $itemStmt->execute([$itemId]);
    $item = $itemStmt->fetch();
    if (!$item || $item['type'] !== 'Persediaan') return;

    $warehouseId = defaultWarehouseId($pdo, $branchId);
    $warehouseUpsert = $pdo->prepare("
        INSERT INTO warehouse_stocks (warehouse_id, item_id, quantity, reserved_quantity, stock_version)
        VALUES (?, ?, ?, 0, 1)
        ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity), stock_version = stock_version + 1
    ");
    $warehouseUpsert->execute([$warehouseId, $itemId, $delta]);

    $branchUpsert = $pdo->prepare("
        INSERT INTO branch_item_stocks (branch_id, item_id, stock, sellable_stock)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            stock = stock + VALUES(stock),
            sellable_stock = sellable_stock + VALUES(sellable_stock)
    ");
    $branchUpsert->execute([$branchId, $itemId, $delta, $delta]);

    $sync = $pdo->prepare("
        UPDATE items i
        JOIN branch_item_stocks s
          ON s.item_id COLLATE utf8mb4_unicode_ci = i.id COLLATE utf8mb4_unicode_ci
         AND s.branch_id COLLATE utf8mb4_unicode_ci = i.branch_id COLLATE utf8mb4_unicode_ci
        SET i.stock = s.stock, i.sellable_stock = s.sellable_stock
        WHERE i.id = ? AND i.branch_id = ?
    ");
    $sync->execute([$itemId, $branchId]);
}

function bumpStockVersionsForMovementReference(PDO $pdo, string $referenceType, string $referenceId): void {
    $stmt = $pdo->prepare("UPDATE warehouse_stocks ws
        JOIN (
            SELECT item_id,source_warehouse_id warehouse_id
            FROM stock_movements
            WHERE reference_type=? AND reference_id=? AND is_voided=0 AND source_warehouse_id IS NOT NULL
            UNION
            SELECT item_id,destination_warehouse_id warehouse_id
            FROM stock_movements
            WHERE reference_type=? AND reference_id=? AND is_voided=0 AND destination_warehouse_id IS NOT NULL
        ) affected ON affected.item_id=ws.item_id AND affected.warehouse_id=ws.warehouse_id
        SET ws.stock_version=ws.stock_version+1");
    $stmt->execute([$referenceType,$referenceId,$referenceType,$referenceId]);
}

function adjustWarehouseStockAllowNegative(PDO $pdo, string $warehouseId, string $branchId, string $itemId, int $delta): void {
    $warehouseStmt = $pdo->prepare("SELECT id,branch_id,is_active FROM warehouses WHERE id=?");
    $warehouseStmt->execute([$warehouseId]);
    $warehouse = $warehouseStmt->fetch();
    if (!$warehouse || !(bool)$warehouse['is_active'] || (string)$warehouse['branch_id'] !== $branchId) {
        throw new InvalidArgumentException('Gudang tujuan tidak valid atau bukan milik cabang penerimaan');
    }
    $itemStmt = $pdo->prepare("SELECT type FROM items WHERE id=?");
    $itemStmt->execute([$itemId]);
    if ($itemStmt->fetchColumn() !== 'Persediaan') return;
    $pdo->prepare("INSERT INTO warehouse_stocks(warehouse_id,item_id,quantity,reserved_quantity,stock_version) VALUES(?,?,?,0,1) ON DUPLICATE KEY UPDATE quantity=quantity+VALUES(quantity),stock_version=stock_version+1")
        ->execute([$warehouseId,$itemId,$delta]);
    $pdo->prepare("INSERT INTO branch_item_stocks(branch_id,item_id,stock,sellable_stock) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE stock=stock+VALUES(stock),sellable_stock=sellable_stock+VALUES(sellable_stock)")
        ->execute([$branchId,$itemId,$delta,$delta]);
    $pdo->prepare("UPDATE items i JOIN branch_item_stocks s ON s.item_id COLLATE utf8mb4_unicode_ci=i.id COLLATE utf8mb4_unicode_ci AND s.branch_id COLLATE utf8mb4_unicode_ci=i.branch_id COLLATE utf8mb4_unicode_ci SET i.stock=s.stock,i.sellable_stock=s.sellable_stock WHERE i.id=? AND i.branch_id=?")
        ->execute([$itemId,$branchId]);
}

function adjustWarehouseStock(PDO $pdo,string $warehouseId,string $branchId,string $itemId,int $delta):void{
    if($delta<0){$stmt=$pdo->prepare("SELECT quantity FROM warehouse_stocks WHERE warehouse_id=? AND item_id=? FOR UPDATE");$stmt->execute([$warehouseId,$itemId]);$available=(int)($stmt->fetchColumn()?:0);if($available+$delta<0)throw new DomainException("Stok item {$itemId} di gudang tidak mencukupi (tersedia {$available})");}
    adjustWarehouseStockAllowNegative($pdo,$warehouseId,$branchId,$itemId,$delta);
}

/**
 * Catat satu kejadian stok dengan referensi dokumen yang dapat diaudit.
 * Kuantitas selalu positif; arah ditentukan oleh gudang sumber/tujuan.
 */
function recordStockMovement(
    PDO $pdo,
    string $itemId,
    ?string $sourceWarehouseId,
    ?string $destinationWarehouseId,
    int $quantity,
    string $movementType,
    string $referenceType,
    ?string $referenceId,
    ?string $referenceNumber,
    string $notes,
    ?string $createdBy,
    ?string $occurredAt = null,
    ?string $reversalOfId = null,
    ?string $correctionGroupId = null,
    ?string $idempotencyKey = null,
    ?float $unitCost = null
): string {
    if ($quantity <= 0 || ($sourceWarehouseId === null && $destinationWarehouseId === null)) {
        throw new InvalidArgumentException('Jurnal stok tidak valid');
    }
    if($idempotencyKey!==null&&$idempotencyKey!==''){
        $existing=$pdo->prepare("SELECT id FROM stock_movements WHERE idempotency_key=? LIMIT 1");
        $existing->execute([$idempotencyKey]);
        $existingId=$existing->fetchColumn();
        if($existingId!==false)return (string)$existingId;
    }
    if ($unitCost === null || ($sourceWarehouseId && $destinationWarehouseId && $movementType === 'transfer')) {
        $unitCost = inventoryMovementUnitCost($pdo, $itemId, $sourceWarehouseId, $destinationWarehouseId, $movementType, $referenceType, $referenceId, substr($occurredAt ?? date('Y-m-d'), 0, 10), $reversalOfId) ?? $unitCost;
    }
    $id='MOV-'.date('ymdHis').'-'.substr(bin2hex(random_bytes(4)),0,8);
    $sql="INSERT INTO stock_movements(id,item_id,source_warehouse_id,destination_warehouse_id,quantity,unit_cost,movement_type,reference_type,reference_id,reference_number,reversal_of_id,correction_group_id,idempotency_key,notes,occurred_at,created_by)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)";
    $values=[$id,$itemId,$sourceWarehouseId,$destinationWarehouseId,$quantity,$unitCost,$movementType,$referenceType,$referenceId,$referenceNumber,$reversalOfId,$correctionGroupId,$idempotencyKey,$notes,$occurredAt??date('Y-m-d H:i:s'),$createdBy];
    $pdo->prepare($sql)->execute($values);
    return $id;
}

/**
 * Perbaikan satu-kali untuk inkonsistensi relasi WO, faktur, dan pembayaran
 * yang ditemukan pada audit produksi 8 Agustus 2026.
 *
 * Semua baris yang diubah disalin dahulu ke data_repair_snapshots. Migrasi
 * sengaja tidak membuat ulang status_log lama karena waktu/aktor historisnya
 * tidak dapat dipastikan tanpa mengarang data audit.
 */
function runProductionIntegrityRepair20260808(PDO $pdo): void {
    $repairKey = 'repair_20260808_wo_invoice_integrity_v1';
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS app_schema_migrations (
            migration_key VARCHAR(100) PRIMARY KEY,
            applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        $pdo->exec("CREATE TABLE IF NOT EXISTS data_repair_snapshots (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            repair_key VARCHAR(100) NOT NULL,
            entity_type VARCHAR(60) NOT NULL,
            entity_id VARCHAR(100) NOT NULL,
            snapshot_json LONGTEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_repair_snapshot_key (repair_key),
            INDEX idx_repair_snapshot_entity (entity_type, entity_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        $check = $pdo->prepare('SELECT COUNT(*) FROM app_schema_migrations WHERE migration_key=?');
        $check->execute([$repairKey]);
        if ((int)$check->fetchColumn() > 0) return;
        if (!$pdo->query("SHOW TABLES LIKE 'sales_invoices'")->fetch()) return;

        $pdo->beginTransaction();
        lockInventoryMutation($pdo);
        $snapshotStmt = $pdo->prepare("INSERT INTO data_repair_snapshots
            (repair_key,entity_type,entity_id,snapshot_json) VALUES(?,?,?,?)");
        $snapshot = static function (string $type, string $id, array $row) use ($snapshotStmt, $repairKey): void {
            $json = json_encode($row, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            if ($json === false) throw new RuntimeException('Gagal membuat snapshot perbaikan data.');
            $snapshotStmt->execute([$repairKey, $type, $id, $json]);
        };

        $deleteInvoice = static function (array $invoice, string $reason) use ($pdo, $snapshot): void {
            $invoiceId = (string)$invoice['id'];
            $snapshot('sales_invoice:' . $reason, $invoiceId, $invoice);

            $paymentStmt = $pdo->prepare('SELECT * FROM customer_payments WHERE invoice_id=? ORDER BY id FOR UPDATE');
            $paymentStmt->execute([$invoiceId]);
            foreach ($paymentStmt->fetchAll() as $payment) {
                $snapshot('customer_payment:' . $reason, (string)$payment['id'], $payment);
            }

            $detailStmt = $pdo->prepare('SELECT * FROM sales_invoice_items WHERE invoice_id=? ORDER BY id FOR UPDATE');
            $detailStmt->execute([$invoiceId]);
            $details = $detailStmt->fetchAll();
            foreach ($details as $detail) {
                $detailId = isset($detail['id']) ? (string)$detail['id'] : $invoiceId . ':' . (string)($detail['item_id'] ?? '');
                $snapshot('sales_invoice_item:' . $reason, $detailId, $detail);
                $itemId = (string)($detail['item_id'] ?? '');
                if ($itemId === '') continue;
                $itemStmt = $pdo->prepare('SELECT type FROM items WHERE id=?');
                $itemStmt->execute([$itemId]);
                if ((string)$itemStmt->fetchColumn() !== 'Persediaan') continue;

                $branchId = (string)($invoice['branch_id'] ?? '');
                $stockStmt = $pdo->prepare('SELECT * FROM branch_item_stocks WHERE branch_id=? AND item_id=? FOR UPDATE');
                $stockStmt->execute([$branchId, $itemId]);
                $stockRow = $stockStmt->fetch();
                if ($stockRow) $snapshot('branch_item_stock_before_restore', $branchId . ':' . $itemId . ':' . $invoiceId, $stockRow);
                adjustBranchStockAllowNegative($pdo, $branchId, $itemId, (int)$detail['qty']);
            }

            $pdo->prepare('DELETE FROM customer_payments WHERE invoice_id=?')->execute([$invoiceId]);
            $pdo->prepare('DELETE FROM sales_invoice_items WHERE invoice_id=?')->execute([$invoiceId]);
            $pdo->prepare('DELETE FROM sales_invoices WHERE id=?')->execute([$invoiceId]);
        };

        $workOrders = $pdo->query('SELECT * FROM work_orders FOR UPDATE')->fetchAll();
        $woById = [];
        $woByNumber = [];
        foreach ($workOrders as $wo) {
            $woById[(string)$wo['id']] = $wo;
            $woByNumber[(string)$wo['wo_number']] = $wo;
        }

        $invoices = $pdo->query('SELECT * FROM sales_invoices ORDER BY created_at,id FOR UPDATE')->fetchAll();
        $invoicesByWo = [];
        foreach ($invoices as $invoice) {
            $woId = trim((string)($invoice['wo_id'] ?? ''));
            if ($woId !== '') $invoicesByWo[$woId][] = $invoice;
        }

        // Hapus hanya duplikat jika WO secara eksplisit menunjuk faktur yang dipertahankan.
        foreach ($invoicesByWo as $woId => $linkedInvoices) {
            if (count($linkedInvoices) < 2 || !isset($woById[$woId])) continue;
            $keepId = (string)($woById[$woId]['invoice_id'] ?? '');
            $knownIds = array_map(static fn(array $row): string => (string)$row['id'], $linkedInvoices);
            if ($keepId === '' || !in_array($keepId, $knownIds, true)) continue;
            foreach ($linkedInvoices as $invoice) {
                if ((string)$invoice['id'] !== $keepId) $deleteInvoice($invoice, 'duplicate');
            }
        }

        // Muat ulang setelah duplikat dibersihkan.
        $remainingInvoices = $pdo->query('SELECT * FROM sales_invoices ORDER BY created_at,id FOR UPDATE')->fetchAll();
        foreach ($remainingInvoices as $invoice) {
            $woId = trim((string)($invoice['wo_id'] ?? ''));
            $invoiceId = (string)$invoice['id'];
            $paymentCountStmt = $pdo->prepare('SELECT COUNT(*) FROM customer_payments WHERE invoice_id=?');
            $paymentCountStmt->execute([$invoiceId]);
            $isEmptyFinancialDocument = (float)$invoice['total'] == 0.0
                && (float)$invoice['payment'] == 0.0
                && (int)$paymentCountStmt->fetchColumn() === 0;
            if (!$isEmptyFinancialDocument || $woId === '') continue;

            if (!isset($woById[$woId])) {
                $deleteInvoice($invoice, 'orphan_zero');
                continue;
            }
            $wo = $woById[$woId];
            if ((string)($wo['invoice_id'] ?? '') !== $invoiceId) {
                $snapshot('work_order_before_invoice_unlink', $woId, $wo);
                $deleteInvoice($invoice, 'non_invoiced_zero');
                $pdo->prepare("UPDATE work_orders SET invoice_id=NULL,invoice_number=NULL WHERE id=?")
                    ->execute([$woId]);
            }
        }

        // Empat nilai ini terbukti tidak sama dengan total detail layanan pada audit.
        $estimateNumbers = ['WO-D260801003','WO-C260730001','WO-C260730002','WO-C260609001'];
        $estimateUpdate = $pdo->prepare('UPDATE work_orders SET estimate_total=total WHERE id=?');
        foreach ($estimateNumbers as $woNumber) {
            if (!isset($woByNumber[$woNumber])) continue;
            $wo = $woByNumber[$woNumber];
            if ((float)$wo['estimate_total'] == (float)$wo['total']) continue;
            $snapshot('work_order_before_estimate_normalization', (string)$wo['id'], $wo);
            $estimateUpdate->execute([(string)$wo['id']]);
        }

        $pdo->prepare('INSERT INTO app_schema_migrations(migration_key) VALUES(?)')->execute([$repairKey]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        error_log('Production integrity repair 20260808 failed: ' . $e->getMessage());
    }
}

/** Pulihkan dua status WO yang terdampak aksi referensial saat faktur salah dibersihkan. */
function runProductionIntegrityRepair20260808StatusRestore(PDO $pdo): void {
    $repairKey = 'repair_20260808_wo_invoice_integrity_v2';
    try {
        $check = $pdo->prepare('SELECT COUNT(*) FROM app_schema_migrations WHERE migration_key=?');
        $check->execute([$repairKey]);
        if ((int)$check->fetchColumn() > 0) return;

        $pdo->beginTransaction();
        $snapshotStmt = $pdo->prepare("INSERT INTO data_repair_snapshots
            (repair_key,entity_type,entity_id,snapshot_json) VALUES(?,?,?,?)");

        // WO ini mempunyai satu faktur sah dan lunas. Kembalikan tautan dua arahnya.
        $invoicedWoStmt = $pdo->prepare("SELECT * FROM work_orders WHERE wo_number=? FOR UPDATE");
        $invoicedWoStmt->execute(['WO-D260801005']);
        $invoicedWo = $invoicedWoStmt->fetch();
        if ($invoicedWo && ((string)($invoicedWo['invoice_id'] ?? '') === '' || (string)$invoicedWo['status'] !== 'Selesai')) {
            $invoiceStmt = $pdo->prepare("SELECT * FROM sales_invoices WHERE wo_id=? ORDER BY id FOR UPDATE");
            $invoiceStmt->execute([(string)$invoicedWo['id']]);
            $linkedInvoices = $invoiceStmt->fetchAll();
            if (count($linkedInvoices) === 1
                && (float)$linkedInvoices[0]['total'] > 0
                && (float)$linkedInvoices[0]['payment'] >= (float)$linkedInvoices[0]['total']) {
                $snapshotStmt->execute([
                    $repairKey,
                    'work_order_before_valid_invoice_relink',
                    (string)$invoicedWo['id'],
                    json_encode($invoicedWo, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                ]);
                $pdo->prepare("UPDATE work_orders SET status='Selesai',invoice_id=?,invoice_number=? WHERE id=?")
                    ->execute([(string)$linkedInvoices[0]['id'], (string)$linkedInvoices[0]['invoice_number'], (string)$invoicedWo['id']]);
            }
        }

        // Faktur nol yang salah pada WO ini sudah dihapus. Dalam alur ringkas,
        // keputusan yang belum berlanjut dikembalikan ke Register.
        $pendingWoStmt = $pdo->prepare("SELECT * FROM work_orders WHERE wo_number=? FOR UPDATE");
        $pendingWoStmt->execute(['WO-C260728001']);
        $pendingWo = $pendingWoStmt->fetch();
        if ($pendingWo && (string)$pendingWo['status'] !== 'Register') {
            $invoiceCountStmt = $pdo->prepare('SELECT COUNT(*) FROM sales_invoices WHERE wo_id=?');
            $invoiceCountStmt->execute([(string)$pendingWo['id']]);
            if ((int)$invoiceCountStmt->fetchColumn() === 0 && !empty($pendingWo['pending_reason'])) {
                $snapshotStmt->execute([
                    $repairKey,
                    'work_order_before_pending_restore',
                    (string)$pendingWo['id'],
                    json_encode($pendingWo, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                ]);
                $pdo->prepare("UPDATE work_orders SET status='Register',invoice_id=NULL,invoice_number=NULL WHERE id=?")
                    ->execute([(string)$pendingWo['id']]);
            }
        }

        $pdo->prepare('INSERT INTO app_schema_migrations(migration_key) VALUES(?)')->execute([$repairKey]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        error_log('Production integrity status restore 20260808 failed: ' . $e->getMessage());
    }
}

/**
 * Bersihkan pilihan warna semu "Lainnya" tanpa menghapus kendaraan, WO, atau
 * faktur. Setiap baris disalin ke data_repair_snapshots sebelum diubah.
 * Kendaraan lama dikosongkan warnanya agar wajib dilengkapi dengan warna nyata
 * pada penyuntingan berikutnya.
 */
function runVehicleOtherColorCleanup20260817(PDO $pdo): void {
    $repairKey = 'repair_20260817_remove_vehicle_color_lainnya_v1';
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS app_schema_migrations (
            migration_key VARCHAR(100) PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        $pdo->exec("CREATE TABLE IF NOT EXISTS data_repair_snapshots (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            repair_key VARCHAR(100) NOT NULL, entity_type VARCHAR(60) NOT NULL,
            entity_id VARCHAR(100) NOT NULL, snapshot_json LONGTEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_repair_snapshot_key (repair_key),
            INDEX idx_repair_snapshot_entity (entity_type, entity_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        $check = $pdo->prepare('SELECT COUNT(*) FROM app_schema_migrations WHERE migration_key=?');
        $check->execute([$repairKey]);
        if ((int)$check->fetchColumn() > 0) return;

        $pdo->beginTransaction();
        $snapshotStmt = $pdo->prepare("INSERT INTO data_repair_snapshots
            (repair_key,entity_type,entity_id,snapshot_json) VALUES(?,?,?,?)");
        $snapshot = static function (string $type, string $id, array $row) use ($snapshotStmt, $repairKey): void {
            $json = json_encode($row, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            if ($json === false) throw new RuntimeException('Gagal membuat snapshot pembersihan warna kendaraan.');
            $snapshotStmt->execute([$repairKey, $type, $id, $json]);
        };

        if ($pdo->query("SHOW TABLES LIKE 'vehicles'")->fetch()) {
            $vehicles = $pdo->query("SELECT * FROM vehicles WHERE LOWER(TRIM(color))='lainnya' FOR UPDATE")->fetchAll();
            $updateVehicle = $pdo->prepare("UPDATE vehicles SET color='', notes=CASE
                WHEN notes LIKE '%[PERLU DILENGKAPI] Warna kendaraan%' THEN notes
                WHEN TRIM(COALESCE(notes,''))='' THEN '[PERLU DILENGKAPI] Warna kendaraan belum diisi.'
                ELSE CONCAT(notes, '\n[PERLU DILENGKAPI] Warna kendaraan belum diisi.') END WHERE id=?");
            foreach ($vehicles as $vehicle) {
                $snapshot('vehicle_before_other_color_cleanup', (string)$vehicle['id'], $vehicle);
                $updateVehicle->execute([(string)$vehicle['id']]);
            }
        }

        foreach (['work_orders' => 'work_order', 'sales_invoices' => 'sales_invoice'] as $table => $entityType) {
            if (!$pdo->query("SHOW TABLES LIKE '{$table}'")->fetch()) continue;
            $rows = $pdo->query("SELECT * FROM {$table} WHERE LOWER(vehicle_info) LIKE '%lainnya%' FOR UPDATE")->fetchAll();
            $update = $pdo->prepare("UPDATE {$table} SET vehicle_info=? WHERE id=?");
            foreach ($rows as $row) {
                $oldInfo = (string)($row['vehicle_info'] ?? '');
                $newInfo = trim((string)preg_replace('/\s*(?:-|–|—|\/)\s*Lainnya\b|\s*\(\s*Lainnya\s*\)/iu', '', $oldInfo));
                $newInfo = preg_replace('/\s{2,}/u', ' ', $newInfo) ?? $newInfo;
                if ($newInfo === $oldInfo) continue;
                $snapshot($entityType . '_before_other_color_cleanup', (string)$row['id'], $row);
                $update->execute([$newInfo, (string)$row['id']]);
            }
        }

        if ($pdo->query("SHOW TABLES LIKE 'vehicle_colors'")->fetch()) {
            $colors = $pdo->query("SELECT * FROM vehicle_colors WHERE LOWER(TRIM(name))='lainnya' FOR UPDATE")->fetchAll();
            foreach ($colors as $color) $snapshot('vehicle_color_before_delete', (string)$color['id'], $color);
            $pdo->exec("DELETE FROM vehicle_colors WHERE LOWER(TRIM(name))='lainnya'");
        }

        $pdo->prepare('INSERT INTO app_schema_migrations(migration_key) VALUES(?)')->execute([$repairKey]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        error_log('Vehicle other color cleanup 20260817 failed: ' . $e->getMessage());
    }
}

function branchCashSummary(PDO $pdo, ?array $actor = null): array {
    $rows=[];
    foreach(cashLedgerAccounts($pdo,$actor??requireAuthenticatedUser($pdo)) as $account){
        if($account['account_type']!=='cash'||!(bool)$account['is_active'])continue;
        $rows[]=['branchId'=>$account['branch_id'],'branchName'=>$account['branch_name'],'accountId'=>$account['id'],'accountName'=>$account['name'],
            'cashReceived'=>$account['cash_received'],'cashExpenses'=>$account['cash_expenses'],'deposited'=>$account['deposited'],
            'balance'=>$account['balance'],'inTransit'=>$account['in_transit'],'mappingError'=>$account['mappingError'],
            'unsubmitted'=>$account['postingEnabled']?$account['unsubmitted']:0];
    }
    return $rows;
}
