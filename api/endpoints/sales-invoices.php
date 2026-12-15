<?php
require_once __DIR__ . '/../customer-document-identity.php';
require_once __DIR__.'/../billing-treatment.php';
require_once __DIR__ . '/../work-order-status.php';
$logSalesInvoiceFailure = static function(string $operation, Throwable $error): string {
    $reference = substr(hash('sha256', uniqid('', true)), 0, 10);
    error_log(sprintf('Sales invoice %s failed [%s] %s in %s:%d', $operation, $reference, $error->getMessage(), $error->getFile(), $error->getLine()));
    return $reference;
};
runVersionedApiBootstrap($pdo, 'sales_invoice_schema_20260827_v1', static function(PDO $pdo): void {
    ensureTableColumn($pdo,'sales_invoice_items','warehouse_id','VARCHAR(20) NULL AFTER item_id');
    ensureTableColumn($pdo,'sales_invoices','manual_receipt_number','VARCHAR(50) NULL AFTER invoice_number');
    $pdo->exec("UPDATE sales_invoices SET manual_receipt_number=NULL WHERE manual_receipt_number IS NOT NULL AND TRIM(manual_receipt_number)=''");
    $manualReceiptIndex = $pdo->query("SHOW INDEX FROM sales_invoices WHERE Key_name='uniq_sales_manual_receipt_number'")->fetch();
    if (!$manualReceiptIndex) $pdo->exec("CREATE UNIQUE INDEX uniq_sales_manual_receipt_number ON sales_invoices(manual_receipt_number)");
});
runVersionedApiBootstrap($pdo, 'sales_invoice_print_note_v1', static function(PDO $pdo): void {
    ensureTableColumn($pdo, 'sales_invoices', 'print_note', 'TEXT NULL');
});
$normalizeManualReceiptNumber = static function ($value): ?string {
    $number = strtoupper(trim(preg_replace('/\s+/', ' ', (string)$value)));
    if ($number === '') return null;
    if (strlen($number) > 50) throw new InvalidArgumentException('No. Nota Fisik maksimal 50 karakter');
    return $number;
};
$assertManualReceiptNumberUnique = static function (PDO $pdo, ?string $number, ?string $excludeId = null): void {
    if ($number === null) return;
    $sql = 'SELECT invoice_number FROM sales_invoices WHERE manual_receipt_number=?' . ($excludeId ? ' AND id<>?' : '') . ' LIMIT 1';
    $stmt = $pdo->prepare($sql);
    $stmt->execute($excludeId ? [$number, $excludeId] : [$number]);
    $existing = $stmt->fetchColumn();
    if ($existing) throw new InvalidArgumentException("No. Nota Fisik {$number} sudah dipakai pada Faktur {$existing}");
};
$normalizeSalesInvoiceItems = static function (PDO $pdo, array $items, string $billingTreatment = 'normal'): array {
    if (!$items) throw new InvalidArgumentException('Tambahkan minimal satu barang atau jasa ke faktur');
    $result=[];$total=0.0;$itemStmt=$pdo->prepare("SELECT id,code,name,receipt_description,type,is_active FROM items WHERE id=?");
    foreach($items as $line){
        $qty=parseBoundedDecimalInteger($line['qty']??1,'1','2147483647','Kuantitas faktur');$price=max(0,(float)($line['price']??0));$itemId=!empty($line['itemId'])?(string)$line['itemId']:null;
        if($itemId){$itemStmt->execute([$itemId]);$item=$itemStmt->fetch();if(!$item||!(bool)$item['is_active'])throw new InvalidArgumentException('Barang atau jasa faktur tidak ditemukan atau nonaktif');$code=(string)$item['code'];$name=(string)$item['name'];$description=trim((string)($line['description']??''))?:(string)($item['receipt_description']??'');$isStockItem=(string)$item['type']==='Persediaan';}
        else{$code=trim((string)($line['code']??''));$name=trim((string)($line['name']??''));$description=trim((string)($line['description']??''));$isStockItem=false;if($name==='')throw new InvalidArgumentException('Nama baris faktur manual wajib diisi');}
        $warehouseId=trim((string)($line['warehouseId']??''))?:null;
        $subtotal=$qty*$price;$total+=$subtotal;$result[]=compact('itemId','warehouseId','code','name','description','price','qty','subtotal','isStockItem');
    }
    assertGoodwillTotal($total, $billingTreatment);
    if(!validBillingTotal($total, $billingTreatment))throw new InvalidArgumentException('Faktur Rp0 harus menggunakan perlakuan Gratis / Goodwill. Isi harga untuk faktur Normal.');
    return ['items'=>$result,'total'=>$total];
};

$recordInitialCustomerPayment = static function (PDO $pdo, string $invoiceId, string $branchId, string $date, float $amount, string $method, array $actor): void {
    if($amount<=0)return;
    $column=$method==='Tunai'?'cash_account_id':'bank_account_id';
    $setting=$pdo->prepare("SELECT {$column} FROM branch_account_settings WHERE branch_id=?");$setting->execute([$branchId]);$accountId=(string)($setting->fetchColumn()?:'');
    $accountStmt=$pdo->prepare("SELECT id,name,account_type,branch_id FROM cash_accounts WHERE id=? AND is_active=1");$accountStmt->execute([$accountId]);$account=$accountStmt->fetch();
    $expected=$method==='Tunai'?'cash':'bank';
    if(!$account||$account['account_type']!==$expected||($account['branch_id']&&$account['branch_id']!==$branchId))throw new InvalidArgumentException('Akun penerimaan pembayaran belum diatur dengan benar untuk cabang ini');
    $branch=$pdo->prepare("SELECT code FROM branches WHERE id=?");$branch->execute([$branchId]);
    $paymentNumber=nextCustomerPaymentNumber($pdo,$branchId,(string)$branch->fetchColumn(),$date);
    $paymentId=generateId();
    $pdo->prepare("INSERT INTO customer_payments(id,payment_number,invoice_id,date,amount,payment_method,account_id,account_name,notes,branch_id,created_by,created_by_name) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
        ->execute([$paymentId,$paymentNumber,$invoiceId,$date,$amount,$method,$account['id'],$account['name'],'Pembayaran saat pembuatan faktur',$branchId,$actor['id']??null,$actor['name']??$actor['username']??null]);
    $invoiceStmt=$pdo->prepare('SELECT invoice_number FROM sales_invoices WHERE id=? FOR UPDATE');$invoiceStmt->execute([$invoiceId]);
    $invoice=$invoiceStmt->fetch();
    if (!$invoice) throw new InvalidArgumentException('Faktur pembayaran awal tidak ditemukan');
    postCustomerPaymentJournal($pdo,['id'=>$paymentId,'payment_number'=>$paymentNumber,'invoice_id'=>$invoiceId,'date'=>$date,'amount'=>$amount,'account_id'=>$account['id'],'branch_id'=>$branchId],$invoice,$actor);
};

$resolveSalesWarehouse=static function(PDO $pdo,string $branchId,?string $requested):string{
    $warehouseId=$requested?:defaultWarehouseId($pdo,$branchId);$stmt=$pdo->prepare("SELECT id FROM warehouses WHERE id=? AND branch_id=? AND is_active=1 AND is_sellable=1");$stmt->execute([$warehouseId,$branchId]);if(!$stmt->fetchColumn())throw new InvalidArgumentException('Gudang penjualan tidak valid, nonaktif, atau tidak diizinkan untuk penjualan');return $warehouseId;
};
$prepareSalesStockItems=static function(PDO $pdo,string $branchId,array $items)use($resolveSalesWarehouse):array{
    foreach($items as &$item){
        if(empty($item['itemId'])||empty($item['isStockItem']))continue;
        $item['warehouseId']=$resolveSalesWarehouse($pdo,$branchId,$item['warehouseId']??null);
    }
    unset($item);
    return $items;
};
$journalSale = static function(PDO $pdo,string $invoiceId,string $invoiceNumber,string $date,string $warehouseId,string $itemId,int $qty,bool $reverse,array $actor,?string $correctionGroupId=null,?string $reversalOfId=null,?string $idempotencyKey=null):string{
    return recordStockMovement($pdo,$itemId,$reverse?null:$warehouseId,$reverse?$warehouseId:null,abs($qty),$reverse?'reversal':'sale','sales_invoice',$invoiceId,$invoiceNumber,($reverse?'Pembalik penjualan ':'Penjualan ').$invoiceNumber,(string)($actor['id']??''),$date.' 12:00:00',$reversalOfId,$correctionGroupId,$idempotencyKey);
};
$postSalesRevenueJournal = static function(PDO $pdo,string $invoiceId,string $invoiceNumber,string $date,string $branchId,float $total,float $serviceTotal,float $goodsTotal,float $goodsCost,array $actor):void {
    // Jasa gratis tanpa biaya persediaan tidak menciptakan jurnal Rp0 atau kas semu.
    if ($total === 0.0 && $goodsCost === 0.0) return;
    $exists=$pdo->prepare('SELECT journal_id FROM journal_postings WHERE source_type=? AND source_id=? AND posting_key=? LIMIT 1');$exists->execute(['sales_invoice',$invoiceId,'SALES_REVENUE']);if($exists->fetchColumn())return;
    $setting=$pdo->prepare('SELECT cash_account_id,bank_account_id FROM branch_account_settings WHERE branch_id=?');$setting->execute([$branchId]);$branchMap=$setting->fetch()?:[];
    $map=array_merge(getDefaultAccountSettings($pdo,$branchId),$branchMap);
    $lines=[];$add=function(string $account,float $debit,float $credit)use(&$lines){if($account!==''&&($debit>0||$credit>0))$lines[]=[$account,$debit,$credit];};
    $add((string)($map['receivableCoaId']??''),$total,0);$add((string)($map['serviceRevenueCoaId']??''),0,$serviceTotal);$add((string)($map['goodsRevenueCoaId']??''),0,$goodsTotal);
    if($goodsCost>0){$defaults=getDefaultAccountSettings($pdo,$branchId);$add(resolveDefaultCoaId($pdo,$defaults,'cogsCoaId','5101'),$goodsCost,0);$add(resolveDefaultCoaId($pdo,$defaults,'inventoryCoaId','110401'),0,$goodsCost);}
    $debit=array_sum(array_column($lines,1));$credit=array_sum(array_column($lines,2));if(!$lines||round($debit,2)!==round($credit,2))throw new InvalidArgumentException('Mapping akun penjualan belum lengkap atau tidak seimbang');
    $journalId=generateId();$userId=$actor['id']??null;[$partyType,$partyId]=resolveJournalParty($pdo,'sales_invoice',$invoiceId);$pdo->prepare("INSERT INTO journal_entries(id,entry_date,entry_number,description,branch_id,source_type,source_id,party_type,party_id,posted,status,created_by,posted_by,posted_at) VALUES(?,?,?,?,?,?,?,?,?,1,'Posted',?,?,NOW())")->execute([$journalId,$date,$invoiceNumber,'Penjualan '.$invoiceNumber,$branchId,'sales_invoice',$invoiceId,$partyType,$partyId,$userId,$userId]);
    $lineInsert=$pdo->prepare('INSERT INTO journal_lines(id,journal_id,account_id,debit,credit,memo) VALUES(?,?,?,?,?,?)');foreach($lines as [$account,$dr,$cr])$lineInsert->execute([generateId(),$journalId,$account,$dr,$cr,'Penjualan '.$invoiceNumber]);
    $pdo->prepare("INSERT INTO journal_postings(id,journal_id,source_type,source_id,posting_key,status) VALUES(?,?,?,?,?,'Posted')")->execute([generateId(),$journalId,'sales_invoice',$invoiceId,'SALES_REVENUE']);
};
$lockedInvoiceBranchIds=static function(PDO $pdo,array $authorization):array{
    $lockedActor=$authorization['actor']??[];$permissions=$authorization['permissions']??[];
    if(!empty($lockedActor['is_owner'])||in_array('*',$permissions,true)||in_array('all_branches',$permissions,true)){
        return array_map('strval',array_column($pdo->query('SELECT id FROM branches ORDER BY id')->fetchAll(),'id'));
    }
    $ids=$authorization['branchAccess'][(string)($lockedActor['id']??'')]??[];
    if(!empty($lockedActor['branch_id']))$ids[]=(string)$lockedActor['branch_id'];
    $ids=array_values(array_unique(array_filter(array_map('strval',$ids),static fn(string $branchId):bool=>$branchId!=='')));sort($ids,SORT_STRING);return $ids;
};
$lockScopedSalesInvoice=static function(PDO $pdo,array $authorization,string $invoiceId)use($lockedInvoiceBranchIds):?array{
    $branchIds=$lockedInvoiceBranchIds($pdo,$authorization);if(!$branchIds)return null;$branchMarks=implode(',',array_fill(0,count($branchIds),'?'));
    $stmt=$pdo->prepare("SELECT * FROM sales_invoices WHERE id=? AND branch_id IN ($branchMarks) FOR UPDATE");$stmt->execute(array_merge([$invoiceId],$branchIds));return $stmt->fetch()?:null;
};
$lockScopedWorkOrder=static function(PDO $pdo,array $authorization,string $workOrderId)use($lockedInvoiceBranchIds):?array{
    $branchIds=$lockedInvoiceBranchIds($pdo,$authorization);if(!$branchIds)return null;$branchMarks=implode(',',array_fill(0,count($branchIds),'?'));
    $stmt=$pdo->prepare("SELECT * FROM work_orders WHERE id=? AND branch_id IN ($branchMarks) FOR UPDATE");$stmt->execute(array_merge([$workOrderId],$branchIds));return $stmt->fetch()?:null;
};

$actor = $requestUser ?? requireAuthenticatedUser($pdo);
switch ($method) {
    case 'GET':
        $allowedBranchIds=getAccessibleBranchIds($pdo,$actor);if(!$allowedBranchIds)respondSuccess([]);$branchMarks=implode(',',array_fill(0,count($allowedBranchIds),'?'));
        $invoiceStmt=$pdo->prepare(CUSTOMER_INVOICE_SELECT . " WHERE i.branch_id IN ($branchMarks) ORDER BY i.date DESC, i.invoice_number DESC");$invoiceStmt->execute($allowedBranchIds);$rows=$invoiceStmt->fetchAll();
        $detailStmt=$pdo->prepare("SELECT d.* FROM sales_invoice_items d JOIN sales_invoices i ON i.id=d.invoice_id WHERE i.branch_id IN ($branchMarks) ORDER BY d.id");$detailStmt->execute($allowedBranchIds);$detailRows=$detailStmt->fetchAll();
        $detailsByInvoice = [];
        foreach ($detailRows as $detail) {
            $detailsByInvoice[$detail['invoice_id']][] = [
                'id' => (string)$detail['id'], 'itemId' => $detail['item_id'], 'warehouseId' => $detail['warehouse_id']??null, 'code' => $detail['code'],
                'name' => $detail['name'], 'description' => $detail['description'],
                'price' => (float)$detail['price'], 'qty' => (int)$detail['qty'],
            ];
        }
        foreach ($rows as &$r) {
            $r['invoiceNumber'] = $r['invoice_number'];
            $r['billingTreatment'] = $r['billing_treatment'] ?? 'normal';
            $r['printNote'] = $r['print_note'] ?? '';
            $r['manualReceiptNumber'] = $r['manual_receipt_number'] ?? null;
            $r['vehicleInfo'] = $r['vehicle_info'];
            $r['total'] = (float)$r['total'];
            $r['payment'] = (float)$r['payment'];
            $r['paymentMethod'] = $r['payment_method'] ?? 'Tunai';
            $r['paymentDate'] = $r['payment_date'] ?? null;
            $r['backdateReason'] = $r['backdate_reason'] ?? null;
            $r['age'] = (int)$r['age'];
            $r['woId'] = $r['wo_id'];
            $r['woNumber'] = $r['wo_number'];
            $r['branchId'] = $r['branch_id'];
            $r['items'] = $detailsByInvoice[$r['id']] ?? [];
        }
        respondSuccess($rows);
        break;

    case 'POST':
        $d = getInput();
        $pdo->beginTransaction();
        try {
            lockInventoryMutation($pdo);
            $authorization=lockInventoryMutationAuthorization($pdo,$actor,'invoice:create');
            $actor=$authorization['actor'];
            if ($id === 'from-work-order') {
                $woId = $d['woId'] ?? null;
                if (!$woId) throw new Exception('WO wajib dipilih');

                $wo=$lockScopedWorkOrder($pdo,$authorization,(string)$woId);
                if (!$wo) throw new DomainException('WO tidak ditemukan',404);
                assertLockedInventoryBranchAccess($authorization,(string)$wo['branch_id']);assertActiveBranch($pdo,(string)$wo['branch_id']);
                if (!empty($wo['invoice_id'])) {
                    throw new Exception('WO sudah memiliki faktur');
                }
                $existingInvoiceStmt = $pdo->prepare('SELECT invoice_number FROM sales_invoices WHERE wo_id=? LIMIT 1 FOR UPDATE');
                $existingInvoiceStmt->execute([$woId]);
                $existingInvoiceNumber = $existingInvoiceStmt->fetchColumn();
                if ($existingInvoiceNumber) throw new Exception('WO sudah memiliki faktur ' . $existingInvoiceNumber);
                if ($wo['status'] !== 'Selesai') {
                    throw new Exception('WO harus berstatus Selesai sebelum difakturkan');
                }

                $date = $d['date'] ?? date('Y-m-d');
                // Pembayaran awal dapat dibagi ke kas dan bank. Klien lama tetap
                // didukung melalui field payment/paymentMethod.
                if (array_key_exists('cashPayment', $d) || array_key_exists('transferPayment', $d)) {
                    $cashPayment = max(0, (float)($d['cashPayment'] ?? 0));
                    $transferPayment = max(0, (float)($d['transferPayment'] ?? 0));
                } else {
                    $legacyPayment = max(0, (float)($d['payment'] ?? 0));
                    $cashPayment = ($d['paymentMethod'] ?? 'Tunai') === 'Tunai' ? $legacyPayment : 0;
                    $transferPayment = ($d['paymentMethod'] ?? 'Tunai') === 'Tunai' ? 0 : $legacyPayment;
                }
                $payment = $cashPayment + $transferPayment;
                $paymentDate = $payment > 0 ? ($d['paymentDate'] ?? $date) : null;
                $backdateReason = trim((string)($d['backdateReason'] ?? ''));
                if ($date > date('Y-m-d') || ($paymentDate && $paymentDate > date('Y-m-d'))) {
                    throw new Exception('Tanggal transaksi tidak boleh melewati hari ini');
                }
                if ($paymentDate && $paymentDate < $date) {
                    throw new Exception('Tanggal pembayaran tidak boleh sebelum tanggal faktur');
                }
                // Hak tanggal mundur dicek di server; tombol UI saja bisa dilewati lewat API.
                if ($date < date('Y-m-d')) assertLockedInventoryPermission($authorization, 'invoice:backdate');
                if (isBackdateReasonRequired($pdo) && ($date < date('Y-m-d') || ($paymentDate && $paymentDate < date('Y-m-d'))) && $backdateReason === '') {
                    throw new Exception('Alasan tanggal mundur wajib diisi');
                }
                $paymentMethod = $cashPayment > 0 && $transferPayment > 0 ? 'Campuran' : ($transferPayment > 0 ? 'Transfer' : 'Tunai');
                $servicesStmt = $pdo->prepare("SELECT * FROM work_order_services WHERE wo_id = ?");
                $servicesStmt->execute([$woId]);
                $services = $servicesStmt->fetchAll();
                $rawInvoiceItems = isset($d['items']) && is_array($d['items']) ? $d['items'] : array_map(function($service) {
                    return [
                        'itemId' => $service['item_id'], 'code' => $service['code'], 'name' => $service['name'],
                        'description' => $service['description'], 'price' => (float)$service['price'], 'qty' => (int)$service['qty'],
                    ];
                }, $services);
                $billingTreatment = normalizeBillingTreatment($wo['billing_treatment'] ?? 'normal');
                $normalizedInvoice = $normalizeSalesInvoiceItems($pdo,$rawInvoiceItems,$billingTreatment);
                $invoiceItems=$prepareSalesStockItems($pdo,(string)$wo['branch_id'],$normalizedInvoice['items']);$total=$normalizedInvoice['total'];
                // Pembayaran awal boleh sebagian. Status dan saldo berikutnya
                // direkonsiliasi dari customer_payments; yang tidak boleh hanya
                // pembayaran melebihi nilai faktur.
                if($payment-$total>0.001)throw new InvalidArgumentException('Jumlah pembayaran tidak boleh melebihi total faktur');
                $status = $payment >= $total ? 'Lunas' : 'Belum Lunas';
                $invoiceId = generateId();
                $invoiceNumber = nextDocumentNumber($pdo, 'sales_invoice', $wo['branch_id'], $date);
                $manualReceiptNumber = $normalizeManualReceiptNumber($d['manualReceiptNumber'] ?? null);
                $assertManualReceiptNumberUnique($pdo, $manualReceiptNumber);

                $description = implode(', ', array_map(function($service) {
                    return !empty($service['description']) ? $service['description'] : $service['name'];
                }, $invoiceItems));

                $insertInvoice = $pdo->prepare("
                    INSERT INTO sales_invoices (
                        id, invoice_number, manual_receipt_number, date, customer_ref_id, customer_id, customer_name,
                        vehicle_info, description, total, payment, payment_date, backdate_reason, payment_method, status, age,
                        wo_id, wo_number, branch_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
                ");
                $identityStmt = $pdo->prepare("SELECT customer_code,COALESCE(NULLIF(TRIM(company_name),''),name) AS name FROM customers WHERE id=?");
                $identityStmt->execute([$wo['customer_ref_id']]);
                $customer = $identityStmt->fetch();
                $insertInvoice->execute([
                    $invoiceId, $invoiceNumber, $manualReceiptNumber, $date,
                    $wo['customer_ref_id'], $customer['customer_code'] ?? $wo['customer_id'], $customer['name'] ?? $wo['customer_name'],
                    trim($wo['vehicle_info'] . ' ' . $wo['plate_number']),
                    $description, $total, $payment, $paymentDate, $backdateReason ?: null, $paymentMethod, $status,
                    $woId, $wo['wo_number'], $wo['branch_id'],
                ]);
                $pdo->prepare('UPDATE sales_invoices SET billing_treatment=?, print_note=? WHERE id=?')->execute([$billingTreatment, trim((string)($d['printNote'] ?? '')), $invoiceId]);

                $insertItem = $pdo->prepare("
                    INSERT INTO sales_invoice_items
                    (invoice_id, item_id, warehouse_id, code, name, description, price, qty, subtotal)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ");
                $goodsCost=0.0;
                foreach ($invoiceItems as $service) {
                    $insertItem->execute([
                        $invoiceId, $service['itemId'], $service['warehouseId'], $service['code'], $service['name'],
                        $service['description'], $service['price'], $service['qty'], $service['subtotal'],
                    ]);
                    if (!empty($service['itemId']) && $service['isStockItem']) {
                        $salesWarehouseId=$resolveSalesWarehouse($pdo,(string)$wo['branch_id'],$service['warehouseId']);
                        adjustWarehouseStockAllowNegative($pdo,$salesWarehouseId,(string)$wo['branch_id'],(string)$service['itemId'],-(int)$service['qty']);
                        $journalSale($pdo,$invoiceId,$invoiceNumber,$date,$salesWarehouseId,(string)$service['itemId'],(int)$service['qty'],false,$actor);
                        $goodsCost+=estimateInventoryUnitCost($pdo,(string)$service['itemId'],$salesWarehouseId,$date)*(int)$service['qty'];
                    }
                }
                $serviceTotal=array_sum(array_map(static fn(array $item):float=>!$item['isStockItem']?(float)$item['subtotal']:0.0,$invoiceItems));
                $goodsTotal=$total-$serviceTotal;
                $postSalesRevenueJournal($pdo,$invoiceId,$invoiceNumber,$date,(string)$wo['branch_id'],$total,$serviceTotal,$goodsTotal,$goodsCost,$actor);

                $updateWo = $pdo->prepare("
                    UPDATE work_orders
                    SET status = 'Selesai', invoice_id = ?, invoice_number = ?
                    WHERE id = ?
                ");
                $updateWo->execute([$invoiceId, $invoiceNumber, $woId]);
                $recordInitialCustomerPayment($pdo,$invoiceId,(string)$wo['branch_id'],(string)($paymentDate??$date),$cashPayment,'Tunai',$actor);
                $recordInitialCustomerPayment($pdo,$invoiceId,(string)$wo['branch_id'],(string)($paymentDate??$date),$transferPayment,'Transfer',$actor);

                $pdo->commit();
                respondSuccess([
                    'id' => $invoiceId,
                    'invoiceNumber' => $invoiceNumber,
                    'status' => $status,
                    'paymentMethod' => $paymentMethod,
                ], 'Faktur berhasil dibuat dari WO');
            }

            $invoiceId = $d['id'] ?? generateId();
            $branchId = (string)($d['branchId'] ?? '');
            assertLockedInventoryBranchAccess($authorization,$branchId);assertActiveBranch($pdo,$branchId);
            if(!empty($d['woId']))throw new InvalidArgumentException('Gunakan proses Faktur dari WO agar pelanggan dan kendaraan terkunci dengan benar');
            $customerStmt=$pdo->prepare("SELECT id,customer_code,COALESCE(NULLIF(TRIM(company_name),''),name) AS name FROM customers WHERE id=?");$customerStmt->execute([(string)($d['customerRefId']??'')]);$customer=$customerStmt->fetch();
            if(!$customer)throw new InvalidArgumentException('Pelanggan wajib dipilih dari data master');
            $invoiceNumber = nextDocumentNumber($pdo, 'sales_invoice', $branchId, $d['date'] ?? null);
            $manualReceiptNumber = $normalizeManualReceiptNumber($d['manualReceiptNumber'] ?? null);
            $assertManualReceiptNumberUnique($pdo, $manualReceiptNumber);
            $paymentMethod = (string)($d['paymentMethod'] ?? 'Tunai');
            if (!in_array($paymentMethod, ['Tunai', 'Transfer'], true)) {
                throw new Exception('Metode pembayaran tidak valid');
            }
            $invoiceDate = (string)($d['date'] ?? date('Y-m-d'));
            $billingTreatment = normalizeBillingTreatment($d['billingTreatment'] ?? 'normal');
            $normalizedInvoice=$normalizeSalesInvoiceItems($pdo,is_array($d['items']??null)?$d['items']:[],$billingTreatment);
            $normalizedInvoice['items']=$prepareSalesStockItems($pdo,$branchId,$normalizedInvoice['items']);
            $invoiceTotal=$normalizedInvoice['total'];$initialPayment=max(0,(float)($d['payment']??0));
            if($initialPayment>$invoiceTotal)throw new InvalidArgumentException('Pembayaran awal tidak boleh melebihi total faktur');
            $paymentDate = (float)($d['payment'] ?? 0) > 0 ? ($d['paymentDate'] ?? $invoiceDate) : null;
            $backdateReason = trim((string)($d['backdateReason'] ?? ''));
            if ($invoiceDate > date('Y-m-d') || ($paymentDate && $paymentDate > date('Y-m-d'))) throw new Exception('Tanggal transaksi tidak boleh melewati hari ini');
            if ($paymentDate && $paymentDate < $invoiceDate) throw new Exception('Tanggal pembayaran tidak boleh sebelum tanggal faktur');
            // Hak tanggal mundur dicek di server; tombol UI saja bisa dilewati lewat API.
            if ($invoiceDate < date('Y-m-d')) assertLockedInventoryPermission($authorization, 'invoice:backdate');
            if (isBackdateReasonRequired($pdo) && ($invoiceDate < date('Y-m-d') || ($paymentDate && $paymentDate < date('Y-m-d'))) && $backdateReason === '') throw new Exception('Alasan tanggal mundur wajib diisi');
            $stmt = $pdo->prepare("INSERT INTO sales_invoices (id, invoice_number, manual_receipt_number, date, customer_ref_id, customer_id, customer_name, vehicle_info, description, total, payment, payment_date, backdate_reason, payment_method, status, age, wo_id, wo_number, branch_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
            $stmt->execute([
                $invoiceId,
                $invoiceNumber, $manualReceiptNumber, $invoiceDate,
                $customer['id'], $customer['customer_code'], $customer['name'],
                $d['vehicleInfo'] ?? '', $d['description'] ?? '',
                $invoiceTotal, $initialPayment, $paymentDate, $backdateReason ?: null, $paymentMethod,
                $initialPayment >= $invoiceTotal ? 'Lunas' : 'Belum Lunas', $d['age'] ?? 0,
                $d['woId'] ?? null, $d['woNumber'] ?? null,
                $branchId
            ]);
            $pdo->prepare('UPDATE sales_invoices SET billing_treatment=?, print_note=? WHERE id=?')->execute([$billingTreatment, trim((string)($d['printNote'] ?? '')), $invoiceId]);

            // Stok dipotong di AKHIR, saat faktur dibuat dari WO.
            // Hanya item Persediaan; jasa dan header Group tidak mengurangi stok.
            $goodsCost=0.0;
            if (!empty($normalizedInvoice['items'])) {
                $itemStmt = $pdo->prepare("INSERT INTO sales_invoice_items (invoice_id, item_id, warehouse_id, code, name, description, price, qty, subtotal) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
                foreach ($normalizedInvoice['items'] as $item) {
                    $itemStmt->execute([
                        $invoiceId, $item['itemId'], $item['warehouseId'], $item['code'],
                        $item['name'], $item['description'],
                        $item['price'], $item['qty'], $item['subtotal']
                    ]);
                    if (!empty($item['itemId']) && $item['isStockItem']) {
                        $salesWarehouseId=$resolveSalesWarehouse($pdo,$branchId,$item['warehouseId']);
                        adjustWarehouseStockAllowNegative($pdo,$salesWarehouseId,$branchId,(string)$item['itemId'],-(int)$item['qty']);
                        $journalSale($pdo,$invoiceId,$invoiceNumber,$invoiceDate,$salesWarehouseId,(string)$item['itemId'],(int)$item['qty'],false,$actor);
                        $goodsCost+=estimateInventoryUnitCost($pdo,(string)$item['itemId'],$salesWarehouseId,$invoiceDate)*(int)$item['qty'];
                    }
                }
            }
            $serviceTotal=array_sum(array_map(static fn(array $item):float=>!$item['isStockItem']?(float)$item['subtotal']:0.0,$normalizedInvoice['items']));
            $goodsTotal=$invoiceTotal-$serviceTotal;
            $postSalesRevenueJournal($pdo,$invoiceId,$invoiceNumber,$invoiceDate,$branchId,$invoiceTotal,$serviceTotal,$goodsTotal,$goodsCost,$actor);
            $recordInitialCustomerPayment($pdo,$invoiceId,$branchId,(string)($paymentDate??$invoiceDate),$initialPayment,$paymentMethod,$actor);

            $pdo->commit();
            respondSuccess(['id' => $invoiceId, 'invoiceNumber' => $invoiceNumber], 'Faktur disimpan dan stok diperbarui');
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            $reference = $logSalesInvoiceFailure('create', $e);
            respondError('Gagal menyimpan faktur. Referensi: ' . $reference, 500);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            respondError($e->getMessage(), transactionExceptionStatus($e, 422));
        }
        break;

    case 'PUT':
        if (!$id) respondError('ID required');
        $d = getInput();
        $pdo->beginTransaction();
        try {
            lockInventoryMutation($pdo);
            $authorization=lockInventoryMutationAuthorization($pdo,$actor,'invoice:edit');
            $actor=$authorization['actor'];
            $current=$lockScopedSalesInvoice($pdo,$authorization,(string)$id);
            if (!$current) throw new DomainException('Faktur tidak ditemukan',404);
            assertLockedInventoryBranchAccess($authorization, (string)$current['branch_id']);
            assertActiveBranch($pdo, (string)$current['branch_id']);
            if (!empty($current['wo_id'])) {
                $linkedWoStmt = $pdo->prepare('SELECT id,branch_id,invoice_id,invoice_number FROM work_orders WHERE id=? LIMIT 1 FOR UPDATE');
                $linkedWoStmt->execute([$current['wo_id']]);
                $linkedWo = $linkedWoStmt->fetch();
                if (!$linkedWo) throw new DomainException('WO terkait faktur tidak ditemukan. Perbaiki relasi data sebelum mengedit faktur.');
                assertLockedInventoryBranchAccess($authorization, (string)$linkedWo['branch_id']);
                $duplicateWoInvoiceStmt = $pdo->prepare('SELECT invoice_number FROM sales_invoices WHERE wo_id=? AND id<>? LIMIT 1 FOR UPDATE');
                $duplicateWoInvoiceStmt->execute([$current['wo_id'], $id]);
                $duplicateWoInvoiceNumber = $duplicateWoInvoiceStmt->fetchColumn();
                if ($duplicateWoInvoiceNumber) throw new DomainException('WO terkait juga terhubung dengan faktur ' . $duplicateWoInvoiceNumber . '.');
                if ((string)$linkedWo['branch_id'] !== (string)$current['branch_id']) throw new DomainException('Cabang faktur tidak sesuai dengan cabang WO terkait.');
                if (!empty($linkedWo['invoice_id']) && (string)$linkedWo['invoice_id'] !== (string)$id) {
                    throw new DomainException('WO terkait sudah menunjuk ke faktur lain.');
                }
                if (empty($linkedWo['invoice_id'])) {
                    $pdo->prepare('UPDATE work_orders SET invoice_id=?,invoice_number=? WHERE id=?')
                        ->execute([$id,$current['invoice_number'],$current['wo_id']]);
                }
            }

            if ($action === 'receipt') {
                // Isi nomor nota fisik saja, tanpa menyentuh total, pembayaran, tanggal, atau stok.
                $number = $normalizeManualReceiptNumber($d['manualReceiptNumber'] ?? null);
                if ($number === null) throw new InvalidArgumentException('No. Nota Fisik wajib diisi');
                $assertManualReceiptNumberUnique($pdo, $number, (string)$id);
                $pdo->prepare('UPDATE sales_invoices SET manual_receipt_number=? WHERE id=?')->execute([$number, $id]);
                $pdo->prepare("INSERT INTO transaction_activity_logs(entity_type,entity_id,entity_number,action_type,reason,snapshot_json,user_id,user_name) VALUES('sales_invoice',?,?,'update',?,?,?,?)")
                    ->execute([$id,$current['invoice_number'],'Nomor nota fisik diisi',json_encode(['before'=>['manual_receipt_number'=>$current['manual_receipt_number']??null],'after'=>['manual_receipt_number'=>$number]],JSON_UNESCAPED_UNICODE),$actor['id']??null,$actor['name']??$actor['username']??null]);
                $pdo->commit();
                respondSuccess(['manualReceiptNumber' => $number], 'Nomor nota fisik tersimpan.');
                return;
            }

            if ($action === 'identity') {
                if (empty($current['wo_id'])) throw new InvalidArgumentException('Koreksi terpadu hanya berlaku untuk faktur dari WO.');
                assertLockedInventoryPermission($authorization,'wo:edit');
                $reason = trim((string)($d['reason'] ?? ''));
                if ($reason === '') throw new InvalidArgumentException('Alasan koreksi wajib diisi.');
                [$customer, $vehicle] = resolveCustomerVehicle($pdo, (string)($d['customerRefId'] ?? ''), (string)($d['vehicleRefId'] ?? ''), true);
                $driverId = trim((string)($d['driverContactId'] ?? ''));
                $driver = null;
                if ($driverId !== '') {
                    $driverStmt = $pdo->prepare("SELECT id,name,phone FROM customer_people WHERE id=? AND customer_id=? AND is_active=1 FOR UPDATE");
                    $driverStmt->execute([$driverId, $customer['id']]);
                    $driver = $driverStmt->fetch();
                    if (!$driver) throw new InvalidArgumentException('Kontak supir tidak ditemukan pada customer tujuan.');
                }
                $woStmt = $pdo->prepare("SELECT * FROM work_orders WHERE id=? FOR UPDATE");
                $woStmt->execute([$current['wo_id']]);
                $wo = $woStmt->fetch();
                if (!$wo) throw new InvalidArgumentException('WO terkait tidak ditemukan.');
                $statusLog = json_decode((string)($wo['status_log'] ?? '[]'), true);
                if (!is_array($statusLog)) $statusLog = [];
                $statusLog[] = [
                    'from' => $wo['status'], 'to' => $wo['status'], 'at' => date('c'),
                    'byUserId' => $actor['id'] ?? '-', 'byUserName' => $actor['name'] ?? 'System',
                    'reason' => sprintf('Koreksi terpadu WO/faktur: %s. %s menjadi %s / %s.', $reason, $wo['customer_name'], $customer['name'], normalizeVehiclePlate($vehicle['plate_number'])),
                ];
                $vehicleInfo = trim(implode(' ', array_filter([$vehicle['brand'], $vehicle['model'], $vehicle['year'], '-', $vehicle['color']]))) . ' ' . normalizeVehiclePlate($vehicle['plate_number']);
                $pdo->prepare("UPDATE work_orders SET customer_ref_id=?,customer_id=?,customer_name=?,vehicle_ref_id=?,plate_number=?,vehicle_info=?,driver_contact_id=?,driver_name=?,driver_phone=?,status_log=? WHERE id=?")
                    ->execute([$customer['id'],$customer['customer_code'],$customer['name'],$vehicle['id'],normalizeVehiclePlate($vehicle['plate_number']),trim(implode(' ',array_filter([$vehicle['brand'],$vehicle['model'],$vehicle['year'],'-',$vehicle['color']]))),$driver['id']??null,$driver['name']??null,$driver['phone']??null,json_encode($statusLog),$wo['id']]);
                $pdo->prepare("UPDATE sales_invoices SET customer_ref_id=?,customer_id=?,customer_name=?,vehicle_info=? WHERE id=?")
                    ->execute([$customer['id'],$customer['customer_code'],$customer['name'],$vehicleInfo,$id]);
                $pdo->exec("CREATE TABLE IF NOT EXISTS sales_invoice_identity_audit_logs (id BIGINT AUTO_INCREMENT PRIMARY KEY,invoice_id VARCHAR(64) NOT NULL,wo_id VARCHAR(64) NOT NULL,reason VARCHAR(255) NOT NULL,before_json LONGTEXT NULL,after_json LONGTEXT NULL,user_id VARCHAR(64) NULL,user_name VARCHAR(150) NULL,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,INDEX idx_invoice_identity_audit(invoice_id,created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
                $pdo->prepare("INSERT INTO sales_invoice_identity_audit_logs(invoice_id,wo_id,reason,before_json,after_json,user_id,user_name) VALUES(?,?,?,?,?,?,?)")
                    ->execute([$id,$wo['id'],substr($reason,0,255),json_encode(['invoice'=>$current,'workOrder'=>$wo]),json_encode(['customerRefId'=>$customer['id'],'customerName'=>$customer['name'],'vehicleRefId'=>$vehicle['id'],'plateNumber'=>normalizeVehiclePlate($vehicle['plate_number']),'driverContactId'=>$driver['id']??null]),$actor['id']??null,$actor['name']??null]);
                $pdo->commit();
                respondSuccess(null, 'Identitas WO dan faktur berhasil dikoreksi tanpa mengubah pembayaran atau stok.');
                return;
            }

            $paymentMethod = (string)($d['paymentMethod'] ?? 'Tunai');
            if (!in_array($paymentMethod, ['Tunai', 'Transfer', 'Campuran'], true)) throw new Exception('Metode pembayaran tidak valid');
            $invoiceDate = (string)($d['date'] ?? date('Y-m-d'));
            $paymentDate = (float)($d['payment'] ?? 0) > 0 ? ($d['paymentDate'] ?? $invoiceDate) : null;
            $backdateReason = trim((string)($d['backdateReason'] ?? ''));
            $manualReceiptNumber = $normalizeManualReceiptNumber($d['manualReceiptNumber'] ?? null);
            $assertManualReceiptNumberUnique($pdo, $manualReceiptNumber, (string)$id);
            if ($invoiceDate > date('Y-m-d') || ($paymentDate && $paymentDate > date('Y-m-d'))) throw new Exception('Tanggal transaksi tidak boleh melewati hari ini');
            if ($paymentDate && $paymentDate < $invoiceDate) throw new Exception('Tanggal pembayaran tidak boleh sebelum tanggal faktur');
            // Edit faktur lama tanpa mengubah tanggal tidak butuh hak tanggal mundur (sama seperti WO).
            if ($invoiceDate !== (string)$current['date'] && $invoiceDate < date('Y-m-d')) assertLockedInventoryPermission($authorization, 'invoice:backdate');
            if (isBackdateReasonRequired($pdo) && ($invoiceDate < date('Y-m-d') || ($paymentDate && $paymentDate < date('Y-m-d'))) && $backdateReason === '') throw new Exception('Alasan tanggal mundur wajib diisi');

            $oldDetails = $pdo->prepare("SELECT d.*,i.type FROM sales_invoice_items d LEFT JOIN items i ON i.id=d.item_id WHERE d.invoice_id=?");
            $oldDetails->execute([$id]);
            $oldDetailsList=$oldDetails->fetchAll();

            $billingTreatment = normalizeBillingTreatment($d['billingTreatment'] ?? $current['billing_treatment'] ?? 'normal');
            $normalizedInvoice=$normalizeSalesInvoiceItems($pdo,isset($d['items'])&&is_array($d['items'])?$d['items']:[],$billingTreatment);
            $items=$normalizedInvoice['items'];$total=$normalizedInvoice['total'];
            $recordedPaymentStmt=$pdo->prepare("SELECT COALESCE(SUM(amount),0) paid,MIN(date) first_date,MAX(date) latest_date,COUNT(DISTINCT payment_method) method_count FROM customer_payments WHERE invoice_id=?");
            $recordedPaymentStmt->execute([$id]);$paymentLedger=$recordedPaymentStmt->fetch();
            $recordedPayment=(float)($paymentLedger['paid']??0);$payment=min($recordedPayment,$total);
            $latestMethodStmt=$pdo->prepare("SELECT payment_method FROM customer_payments WHERE invoice_id=? ORDER BY date DESC,created_at DESC,id DESC LIMIT 1");
            $latestMethodStmt->execute([$id]);$latestMethod=(string)($latestMethodStmt->fetchColumn()?:'Tunai');
            $paymentDate=$recordedPayment>0?($paymentLedger['latest_date']??null):null;
            $paymentMethod=(int)($paymentLedger['method_count']??0)>1?'Campuran':($latestMethod==='Tunai'?'Tunai':'Transfer');
            if(!empty($paymentLedger['first_date'])&&$paymentLedger['first_date']<$invoiceDate)throw new InvalidArgumentException('Tanggal faktur tidak boleh setelah tanggal pembayaran yang sudah tercatat');
            if($recordedPayment>$total)throw new InvalidArgumentException('Total faktur baru lebih kecil dari pembayaran yang sudah tercatat');
            $status = $payment >= $total ? 'Lunas' : 'Belum Lunas';

            // Invoice dari WO mengunci pelanggan, kendaraan, cabang, dan referensi WO.
            $customerRefId = !empty($current['wo_id']) ? $current['customer_ref_id'] : ($d['customerRefId'] ?? '');
            $customerId = !empty($current['wo_id']) ? $current['customer_id'] : ($d['customerId'] ?? '');
            $customerName = !empty($current['wo_id']) ? $current['customer_name'] : ($d['customerName'] ?? '');
            $vehicleInfo = !empty($current['wo_id']) ? $current['vehicle_info'] : ($d['vehicleInfo'] ?? '');
            $branchId = !empty($current['wo_id']) ? $current['branch_id'] : ($d['branchId'] ?? 'BR-001');
            assertLockedInventoryBranchAccess($authorization, (string)$branchId);
            assertActiveBranch($pdo, (string)$branchId);
            if (empty($current['wo_id'])) {
                if ($customerRefId === '') throw new InvalidArgumentException('Pelanggan wajib dipilih');
                $customerStmt = $pdo->prepare("SELECT id,customer_code,COALESCE(NULLIF(TRIM(company_name),''),name) AS name FROM customers WHERE id=? AND is_active=1");
                $customerStmt->execute([$customerRefId]);
                $customer = $customerStmt->fetch();
                if (!$customer) throw new InvalidArgumentException('Pelanggan tidak ditemukan atau nonaktif');
                $customerId = $customer['customer_code'];
                $customerName = $customer['name'];
            }
            $items=$prepareSalesStockItems($pdo,(string)$branchId,$items);
            $oldStockLines=[];
            foreach($oldDetailsList as $detail){
                if(empty($detail['item_id'])||(string)$detail['type']!=='Persediaan')continue;
                $warehouse=(string)($detail['warehouse_id']?:defaultWarehouseId($pdo,(string)$current['branch_id']));
                $key=$warehouse.'|'.(string)$detail['item_id'];$oldStockLines[$key]=($oldStockLines[$key]??0)+(int)$detail['qty'];
            }
            $newStockLines=[];
            foreach($items as $item){
                if(empty($item['itemId'])||empty($item['isStockItem']))continue;
                $key=(string)$item['warehouseId'].'|'.(string)$item['itemId'];$newStockLines[$key]=($newStockLines[$key]??0)+(int)$item['qty'];
            }
            ksort($oldStockLines);ksort($newStockLines);
            $stockImpactChanged=$oldStockLines!==$newStockLines||(string)$current['branch_id']!==(string)$branchId;
            $movementDateChanged=(string)$current['date']!==$invoiceDate;
            $movementMetadataChanged=$movementDateChanged;
            $correctionGroupId=$stockImpactChanged?'CORR-SI-'.date('YmdHis').'-'.substr(bin2hex(random_bytes(4)),0,8):null;
            if($stockImpactChanged){
                foreach($oldDetailsList as $detail){
                    if(empty($detail['item_id'])||(string)$detail['type']!=='Persediaan')continue;
                    $oldWarehouseId=(string)($detail['warehouse_id']?:defaultWarehouseId($pdo,(string)$current['branch_id']));
                    adjustWarehouseStockAllowNegative($pdo,$oldWarehouseId,(string)$current['branch_id'],(string)$detail['item_id'],(int)$detail['qty']);
                }
                $pdo->prepare("UPDATE stock_movements SET is_voided=1,voided_at=NOW(),voided_by=?,void_reason='Faktur diedit' WHERE reference_type='sales_invoice' AND reference_id=? AND is_voided=0")
                    ->execute([$actor['id']??null,$id]);
            }

            $stmt = $pdo->prepare("UPDATE sales_invoices SET invoice_number=?, manual_receipt_number=?, date=?, customer_ref_id=?, customer_id=?, customer_name=?, vehicle_info=?, description=?, total=?, payment=?, payment_date=?, backdate_reason=?, payment_method=?, status=?, age=?, branch_id=? WHERE id=?");
            $stmt->execute([
                $current['invoice_number'], $manualReceiptNumber, $invoiceDate, $customerRefId, $customerId, $customerName, $vehicleInfo,
                $d['description'] ?? '', $total, $payment, $paymentDate, $backdateReason ?: null, $paymentMethod,
                $status, $d['age'] ?? 0, $branchId, $id
            ]);
            $printNote = trim((string)($d['printNote'] ?? $current['print_note'] ?? ''));
            $pdo->prepare('UPDATE sales_invoices SET billing_treatment=?, print_note=? WHERE id=?')->execute([$billingTreatment, $printNote, $id]);

            $pdo->prepare("DELETE FROM sales_invoice_items WHERE invoice_id=?")->execute([$id]);
            $insertItem = $pdo->prepare("INSERT INTO sales_invoice_items (invoice_id,item_id,warehouse_id,code,name,description,price,qty,subtotal) VALUES (?,?,?,?,?,?,?,?,?)");
            $goodsCost=0.0;
            foreach ($items as $lineIndex=>$item) {
                $insertItem->execute([$id,$item['itemId'],$item['warehouseId'],$item['code'],$item['name'],$item['description'],$item['price'],$item['qty'],$item['subtotal']]);
                if ($stockImpactChanged && !empty($item['itemId']) && $item['isStockItem']) {
                    $salesWarehouseId=(string)$item['warehouseId'];
                    adjustWarehouseStockAllowNegative($pdo,$salesWarehouseId,(string)$branchId,(string)$item['itemId'],-(int)$item['qty']);
                    $journalSale($pdo,$id,(string)$current['invoice_number'],$invoiceDate,$salesWarehouseId,(string)$item['itemId'],(int)$item['qty'],false,$actor,$correctionGroupId,null,$correctionGroupId.':'.$item['itemId'].':'.$salesWarehouseId.':'.$lineIndex.':apply');
                }
                if(!empty($item['itemId'])&&$item['isStockItem'])$goodsCost+=estimateInventoryUnitCost($pdo,(string)$item['itemId'],(string)$item['warehouseId'],$invoiceDate)*(int)$item['qty'];
            }
            deleteOperationalJournal($pdo,'sales_invoice',(string)$id,'SALES_REVENUE');
            $serviceTotal=array_sum(array_map(static fn(array $item):float=>!$item['isStockItem']?(float)$item['subtotal']:0.0,$items));
            $postSalesRevenueJournal($pdo,$id,(string)$current['invoice_number'],$invoiceDate,(string)$branchId,$total,$serviceTotal,$total-$serviceTotal,$goodsCost,$actor);
            if(!$stockImpactChanged&&$movementDateChanged)bumpStockVersionsForMovementReference($pdo,'sales_invoice',$id);
            if(!$stockImpactChanged&&$movementMetadataChanged)$pdo->prepare("UPDATE stock_movements SET occurred_at=CONCAT(?,' 12:00:00') WHERE reference_type='sales_invoice' AND reference_id=? AND is_voided=0")
                ->execute([$invoiceDate,$id]);
            $afterSnapshot=['document'=>array_merge($current,['date'=>$invoiceDate,'description'=>$d['description']??'','total'=>$total,'payment'=>$payment,'status'=>$status,'branch_id'=>$branchId,'billing_treatment'=>$billingTreatment,'print_note'=>$printNote]),'items'=>$items];
            $pdo->prepare("INSERT INTO transaction_activity_logs(entity_type,entity_id,entity_number,action_type,reason,snapshot_json,user_id,user_name) VALUES('sales_invoice',?,?,'update',?,?,?,?)")
                ->execute([$id,$current['invoice_number'],$stockImpactChanged?'Perubahan berdampak stok':($movementMetadataChanged?'Perubahan tanggal tanpa perubahan saldo':'Perubahan non-stok'),json_encode(['before'=>['document'=>$current,'items'=>$oldDetailsList],'after'=>$afterSnapshot],JSON_UNESCAPED_UNICODE),$actor['id']??null,$actor['name']??$actor['username']??null]);
            $pdo->commit();
            respondSuccess(null, $stockImpactChanged?'Faktur dan stok berhasil diperbarui':'Faktur berhasil diperbarui tanpa mengubah saldo stok');
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            $reference = $logSalesInvoiceFailure('update', $e);
            respondError('Gagal memperbarui faktur. Referensi: ' . $reference, 500);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            respondError($e->getMessage(), transactionExceptionStatus($e, 422));
        }
        break;

    case 'DELETE':
        if (!$id) respondError('ID required');
        $deleteInput=getInput();
        $deleteReason=trim((string)($deleteInput['reason']??''))?:'Dihapus oleh pengguna';
        $pdo->beginTransaction();
        try {
            lockInventoryMutation($pdo);
            $authorization=lockInventoryMutationAuthorization($pdo,$actor,'invoice:delete');
            $actor=$authorization['actor'];
            $invoiceRow=$lockScopedSalesInvoice($pdo,$authorization,(string)$id);
            if (!$invoiceRow) throw new DomainException('Faktur tidak ditemukan',404);
            assertLockedInventoryBranchAccess($authorization, (string)$invoiceRow['branch_id']);
            assertActiveBranch($pdo, (string)$invoiceRow['branch_id']);
            $paymentCount=$pdo->prepare("SELECT COUNT(*) FROM customer_payments WHERE invoice_id=?");$paymentCount->execute([$id]);
            if ((float)$invoiceRow['payment'] > 0 || (int)$paymentCount->fetchColumn()>0) throw new Exception('Hapus pembayaran terlebih dahulu sebelum menghapus faktur');
            $linkedWoId = trim((string)($invoiceRow['wo_id'] ?? '')) ?: null;
            $reverseWoStmt = $pdo->prepare("SELECT id,wo_number,branch_id,invoice_id,invoice_number FROM work_orders WHERE invoice_id=? FOR UPDATE");
            $reverseWoStmt->execute([$id]);
            $reverseWorkOrders = $reverseWoStmt->fetchAll();
            foreach($reverseWorkOrders as $reverseWorkOrder)assertLockedInventoryBranchAccess($authorization,(string)$reverseWorkOrder['branch_id']);
            $linkedWorkOrder = null;
            if ($linkedWoId !== null) {
                $linkedWoStmt = $pdo->prepare("SELECT id,wo_number,branch_id,invoice_id,invoice_number FROM work_orders WHERE id=? FOR UPDATE");
                $linkedWoStmt->execute([$linkedWoId]);
                $linkedWorkOrder = $linkedWoStmt->fetch();
                if (!$linkedWorkOrder) throw new DomainException('WO terkait faktur tidak ditemukan. Perbaiki relasi sebelum menghapus faktur.');
                assertLockedInventoryBranchAccess($authorization, (string)$linkedWorkOrder['branch_id']);
                if ((string)$linkedWorkOrder['branch_id'] !== (string)$invoiceRow['branch_id']) {
                    throw new DomainException('Cabang WO dan faktur tidak sama. Perbaiki relasi sebelum menghapus faktur.');
                }
                assertActiveBranch($pdo, (string)$linkedWorkOrder['branch_id']);
                if ((string)($linkedWorkOrder['invoice_id'] ?? '') !== (string)$id
                    || (string)($linkedWorkOrder['invoice_number'] ?? '') !== (string)$invoiceRow['invoice_number']) {
                    throw new DomainException('Relasi WO dan faktur tidak cocok. Perbaiki relasi sebelum menghapus faktur.');
                }
                if (count($reverseWorkOrders) !== 1 || (string)$reverseWorkOrders[0]['id'] !== $linkedWoId) {
                    throw new DomainException('Faktur terhubung ke lebih dari satu WO atau relasinya tidak lengkap. Perbaiki relasi terlebih dahulu.');
                }
            } elseif (count($reverseWorkOrders) > 0) {
                throw new DomainException('Relasi faktur ke WO tidak lengkap. Perbaiki relasi sebelum menghapus faktur.');
            }
            // Kembalikan stok sebelum detail ikut terhapus oleh ON DELETE CASCADE.
            $details = $pdo->prepare("
                SELECT d.*, i.branch_id, m.type
                FROM sales_invoice_items d
                JOIN sales_invoices i ON i.id = d.invoice_id
                LEFT JOIN items m ON m.id = d.item_id
                WHERE d.invoice_id = ?
            ");
            $details->execute([$id]);
            $invoiceDetails=$details->fetchAll();
            foreach ($invoiceDetails as $detail) {
                if (!empty($detail['item_id']) && (string)$detail['type']==='Persediaan') {
                    $oldWarehouseId=(string)($detail['warehouse_id']?:defaultWarehouseId($pdo,(string)$detail['branch_id']));
                    adjustWarehouseStockAllowNegative($pdo,$oldWarehouseId,(string)$detail['branch_id'],(string)$detail['item_id'],(int)$detail['qty']);
                }
            }
            $snapshot=['document'=>$invoiceRow,'items'=>$invoiceDetails];
            $pdo->prepare("INSERT INTO transaction_activity_logs(entity_type,entity_id,entity_number,action_type,reason,snapshot_json,user_id,user_name) VALUES('sales_invoice',?,?,'delete',?,?,?,?)")
                ->execute([$id,$invoiceRow['invoice_number'],substr($deleteReason,0,255),json_encode($snapshot,JSON_UNESCAPED_UNICODE),$actor['id']??null,$actor['name']??$actor['username']??null]);
            $pdo->prepare("UPDATE stock_movements SET is_voided=1,voided_at=NOW(),voided_by=?,void_reason=? WHERE reference_type='sales_invoice' AND reference_id=? AND is_voided=0")
                ->execute([$actor['id']??null,substr($deleteReason,0,255),$id]);
            deleteOperationalJournal($pdo,'sales_invoice',(string)$id,'SALES_REVENUE');
            if ($linkedWoId !== null) {
                // Catat dulu bila WO ternyata tidak berstatus Selesai (mis. dibuka ulang).
                transitionWorkOrderStatus($pdo, $linkedWoId, 'Selesai', $actor, '[SYSTEM_SYNC] Faktur ' . $invoiceRow['invoice_number'] . ' dihapus; WO dikembalikan ke Selesai.');
                $unlinkWoStmt = $pdo->prepare("UPDATE work_orders SET status='Selesai', invoice_id=NULL, invoice_number=NULL, updated_at=CURRENT_TIMESTAMP(6) WHERE id=? AND invoice_id=? AND invoice_number=?");
                $unlinkWoStmt->execute([$linkedWoId, $id, $invoiceRow['invoice_number']]);
                if ($unlinkWoStmt->rowCount() !== 1) throw new DomainException('Relasi WO berubah saat faktur dihapus. Muat ulang data lalu coba lagi.');
            }
            $pdo->prepare("DELETE FROM sales_invoices WHERE id=?")->execute([$id]);
            $pdo->commit();
            respondSuccess(null, 'Faktur dihapus, stok dikembalikan, dan jejak tersimpan di Log Aktivitas');
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            $reference = $logSalesInvoiceFailure('delete', $e);
            respondError('Gagal menghapus faktur. Referensi: ' . $reference, 500);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            respondError($e->getMessage(), transactionExceptionStatus($e, 422));
        }
        break;

    default: respondError('Method not allowed', 405);
}
