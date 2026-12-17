<?php
require_once __DIR__ . '/../item-branch-minimum.php';
require_once __DIR__ . '/../item-substitutes.php';
require_once __DIR__ . '/../item-images.php';
ensureItemMinimumStockSchema($pdo);
ensureItemImageSchema($pdo);
ensureItemBranchMinimumSchema($pdo);
ensureItemSubstituteSchema($pdo);
function safeItemSchemaExec(PDO $pdo, string $sql, string $label): void {
    // Required schema must fail closed, not leave item writes partially bootstrapped.
    $pdo->exec($sql);
}
ensureTableColumn($pdo, 'vehicle_brands', 'item_code', 'CHAR(2) NULL AFTER name');
$brandCodeMap=['UNIVERSAL'=>'01','TOYOTA'=>'02','DAIHATSU'=>'03','HONDA'=>'04','MITSUBISHI'=>'05','SUZUKI'=>'06','WULING'=>'07','NISSAN'=>'08','DATSUN'=>'09','ISUZU'=>'10','MAZDA'=>'11','FORD'=>'12','CHEVROLET'=>'13','KIA'=>'14','HYUNDAI'=>'15'];
$brandCodeUpdate=$pdo->prepare("UPDATE vehicle_brands SET item_code=? WHERE UPPER(name)=?");foreach($brandCodeMap as $brandName=>$brandCode){$brandCodeUpdate->execute([$brandCode,$brandName]);}
$universalId='VB-'.substr(sha1('universal'),0,16);$pdo->prepare("INSERT IGNORE INTO vehicle_brands(id,name,item_code,is_active,sort_order) VALUES (?,'Universal','01',1,0)")->execute([$universalId]);
ensureTableColumn($pdo, 'items', 'vehicle_brand_id', 'VARCHAR(64) NULL AFTER brand');
ensureTableColumn($pdo, 'items', 'vehicle_brand_name', 'VARCHAR(100) NULL AFTER vehicle_brand_id');
ensureTableColumn($pdo, 'items', 'item_brand_id', 'VARCHAR(64) NULL AFTER brand');
safeItemSchemaExec($pdo,"CREATE TABLE IF NOT EXISTS item_vehicle_brands(item_id VARCHAR(64) NOT NULL,vehicle_brand_id VARCHAR(64) NOT NULL,sort_order INT NOT NULL DEFAULT 0,PRIMARY KEY(item_id,vehicle_brand_id),INDEX idx_ivb_brand(vehicle_brand_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",'item_vehicle_brands');
safeItemSchemaExec($pdo,"CREATE TABLE IF NOT EXISTS item_vehicle_compatibilities(id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,item_id VARCHAR(64) NOT NULL,brand_id VARCHAR(64) NOT NULL,model_id VARCHAR(64) NULL,generation_id VARCHAR(64) NULL,engine_cc SMALLINT UNSIGNED NULL,sort_order INT NOT NULL DEFAULT 0,INDEX idx_ivc_item(item_id),INDEX idx_ivc_vehicle(brand_id,model_id,generation_id,engine_cc)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",'item_vehicle_compatibilities');
ensureTableColumn($pdo, 'item_vehicle_compatibilities', 'engine_type', 'VARCHAR(20) NULL AFTER engine_cc');
ensureTableColumn($pdo, 'item_vehicle_compatibilities', 'year_from', 'SMALLINT UNSIGNED NULL AFTER generation_id');
ensureTableColumn($pdo, 'item_vehicle_compatibilities', 'year_to', 'SMALLINT UNSIGNED NULL AFTER year_from');
ensureTableColumn($pdo, 'item_vehicle_compatibilities', 'engine_code', 'VARCHAR(50) NULL AFTER engine_type');
ensureTableColumn($pdo, 'item_vehicle_compatibilities', 'variant', 'VARCHAR(100) NULL AFTER engine_code');
ensureTableColumn($pdo, 'item_vehicle_compatibilities', 'transmission', 'VARCHAR(20) NULL AFTER variant');
ensureTableColumn($pdo, 'item_vehicle_compatibilities', 'hvac_type', 'VARCHAR(30) NULL AFTER transmission');
ensureTableColumn($pdo, 'item_vehicle_compatibilities', 'fitment_status', "VARCHAR(20) NOT NULL DEFAULT 'Pending' AFTER hvac_type");
ensureTableColumn($pdo, 'item_vehicle_compatibilities', 'source', 'VARCHAR(255) NULL AFTER fitment_status');
ensureTableColumn($pdo, 'item_vehicle_compatibilities', 'notes', 'VARCHAR(500) NULL AFTER source');
ensureTableColumn($pdo, 'items', 'oem_part_number', 'VARCHAR(100) NULL AFTER barcode');
ensureTableColumn($pdo, 'items', 'alternate_part_numbers', 'VARCHAR(500) NULL AFTER oem_part_number');
ensureTableColumn($pdo, 'items', 'technical_notes', 'TEXT NULL AFTER alternate_part_numbers');
safeItemSchemaExec($pdo,"CREATE TABLE IF NOT EXISTS item_product_types(id VARCHAR(64) NOT NULL PRIMARY KEY,code VARCHAR(20) NOT NULL UNIQUE,name VARCHAR(100) NOT NULL UNIQUE,category_id VARCHAR(64) NULL,is_active TINYINT(1) NOT NULL DEFAULT 1,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",'item_product_types');
ensureTableColumn($pdo, 'items', 'product_type_id', 'VARCHAR(64) NULL AFTER category_name');
ensureTableColumn($pdo, 'items', 'product_type_name', 'VARCHAR(100) NULL AFTER product_type_id');
$pdo->exec("INSERT IGNORE INTO item_product_types(id,code,name,category_id,is_active) VALUES ('IPT-MOTOR-BLOWER','MB','MOTOR BLOWER',(SELECT id FROM item_categories WHERE LOWER(TRIM(name))='sparepart ac' LIMIT 1),1)");
ensureTableColumn($pdo, 'items', 'verification_status', "VARCHAR(20) NOT NULL DEFAULT 'Verified' AFTER is_active");
ensureTableColumn($pdo, 'items', 'created_by', 'VARCHAR(64) NULL AFTER verification_status');
ensureTableColumn($pdo, 'items', 'verified_by', 'VARCHAR(64) NULL AFTER created_by');
ensureTableColumn($pdo, 'items', 'merged_into_item_id', 'VARCHAR(64) NULL AFTER verified_by');
safeItemSchemaExec($pdo,"CREATE TABLE IF NOT EXISTS item_verification_audit(id BIGINT AUTO_INCREMENT PRIMARY KEY,item_id VARCHAR(64) NOT NULL,action VARCHAR(30) NOT NULL,target_item_id VARCHAR(64) NULL,user_id VARCHAR(64) NULL,user_name VARCHAR(150) NULL,detail TEXT NULL,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,INDEX idx_item_verify(item_id,created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",'item_verification_audit');
function itemCodeSegment(string $value, string $fallback): string {
    $normalized = strtoupper(trim((string)preg_replace('/[^A-Z0-9]+/i', ' ', $value)));
    $digits = preg_replace('/\D/', '', $normalized);
    if ($digits !== '') return str_pad(substr($digits, -2), 2, '0', STR_PAD_LEFT);
    $words = array_values(array_filter(preg_split('/\s+/', $normalized) ?: []));
    $code = count($words) > 1 ? substr($words[0],0,1).substr($words[1],0,1) : substr($words[0] ?? $fallback,0,2);
    return str_pad($code, 2, 'X');
}

function assertItemTextLength(mixed $value, int $max, string $label): void {
    if (strlen(trim((string)$value)) > $max) throw new InvalidArgumentException("{$label} maksimal {$max} karakter");
}

function nextAutomaticItemCode(PDO $pdo, string $categoryCode, string $categoryName, string $brandCode, string $type): string {
    $categoryPart = itemCodeSegment($categoryCode !== '' ? $categoryCode : $categoryName, '00');
    $fallback = '01';
    $brandPart = itemCodeSegment($brandCode, $fallback);
    $prefix = $categoryPart.$brandPart;
    $stmt = $pdo->prepare("SELECT code FROM items WHERE code LIKE ? FOR UPDATE");
    $stmt->execute([$prefix.'-%']);
    $max = 0;
    foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $code) {
        if (preg_match('/^'.preg_quote($prefix,'/').'-(\d{4})$/', strtoupper((string)$code), $match)) $max=max($max,(int)$match[1]);
    }
    if ($max >= 9999) throw new InvalidArgumentException("Urutan kode {$prefix} sudah mencapai batas 9999");
    return $prefix.'-'.str_pad((string)($max+1),4,'0',STR_PAD_LEFT);
}
function resolveUniversalVehicleBrand(PDO $pdo, string $requestedVehicleBrandId = ''): array {
    $requestedVehicleBrandId = trim((string)$requestedVehicleBrandId);
    if ($requestedVehicleBrandId !== '') {
        $vehicleBrandStmt = $pdo->prepare("SELECT id,name,item_code FROM vehicle_brands WHERE id=?");
        $vehicleBrandStmt->execute([$requestedVehicleBrandId]);
        $vehicleBrand = $vehicleBrandStmt->fetch();
        if (!$vehicleBrand) throw new InvalidArgumentException('Merek kendaraan untuk kode barang tidak ditemukan');
        return $vehicleBrand;
    }

    $vehicleBrand = $pdo->query("SELECT id,name,item_code FROM vehicle_brands WHERE UPPER(name)='UNIVERSAL' LIMIT 1")->fetch();
    if (!$vehicleBrand) {
        $universalId = 'VB-'.substr(sha1('universal'),0,16);
        $pdo->prepare("INSERT IGNORE INTO vehicle_brands(id,name,item_code,is_active,sort_order) VALUES (?,'Universal','01',1,0)")->execute([$universalId]);
        $vehicleBrandById = $pdo->prepare("SELECT id,name,item_code FROM vehicle_brands WHERE id=?");
        $vehicleBrandById->execute([$universalId]);
        $vehicleBrand = $vehicleBrandById->fetch();
    }

    if (!$vehicleBrand) {
        $vehicleBrand = $pdo->query("SELECT id,name,item_code FROM vehicle_brands WHERE is_active=1 ORDER BY sort_order,name LIMIT 1")->fetch();
    }

    if (!$vehicleBrand) throw new InvalidArgumentException('Merek kendaraan untuk kode barang wajib dipilih');
    return $vehicleBrand;
}

function replaceItemVehicleCompatibilities(PDO $pdo, string $itemId, array $rawRows, string $fallbackBrandId, bool $canVerifyFitment): void {
    $rows = $rawRows;
    $protectedFitments = [];
    if (!$canVerifyFitment) {
        $protectedFitmentStmt = $pdo->prepare("SELECT brand_id,model_id,generation_id,year_from,year_to,engine_cc,engine_type,engine_code,variant,transmission,hvac_type,fitment_status,source,notes FROM item_vehicle_compatibilities WHERE item_id=? AND fitment_status IN ('Verified','Rejected') ORDER BY sort_order,id");
        $protectedFitmentStmt->execute([$itemId]);
        $protectedFitments = $protectedFitmentStmt->fetchAll();
    }
    $brandCheck = $pdo->prepare("SELECT id FROM vehicle_brands WHERE id=? AND is_active=1");
    $modelCheck = $pdo->prepare("SELECT id FROM vehicle_models WHERE id=? AND brand_id=? AND is_active=1");
    $generationCheck = $pdo->prepare("SELECT id FROM vehicle_generations WHERE id=? AND model_id=? AND is_active=1");
    $existingStatusStmt = $pdo->prepare("SELECT fitment_status FROM item_vehicle_compatibilities WHERE item_id=? AND brand_id=? AND model_id<=>? AND generation_id<=>? AND year_from<=>? AND year_to<=>? AND engine_cc<=>? AND engine_type<=>? AND engine_code<=>? AND variant<=>? AND transmission<=>? AND hvac_type<=>? AND source<=>? AND notes<=>? LIMIT 1");
    $insert = $pdo->prepare("INSERT INTO item_vehicle_compatibilities(item_id,brand_id,model_id,generation_id,year_from,year_to,engine_cc,engine_type,engine_code,variant,transmission,hvac_type,fitment_status,source,notes,sort_order) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    $seen = [];
    $normalizedRows = [];
    foreach ($rows as $position => $row) {
        $brandId = trim((string)($row['brandId'] ?? '')) ?: $fallbackBrandId;
        $modelId = trim((string)($row['modelId'] ?? '')) ?: null;
        $generationId = trim((string)($row['generationId'] ?? '')) ?: null;
        $engineCc = max(0, (int)($row['engineCc'] ?? 0)) ?: null;
        $engineType = ucfirst(strtolower(trim((string)($row['engineType'] ?? '')))) ?: null;
        $yearFrom = max(0, (int)($row['yearFrom'] ?? 0)) ?: null;
        $yearTo = max(0, (int)($row['yearTo'] ?? 0)) ?: null;
        $engineCode = trim((string)($row['engineCode'] ?? '')) ?: null;
        $variant = trim((string)($row['variant'] ?? '')) ?: null;
        $transmission = strtoupper(trim((string)($row['transmission'] ?? ''))) ?: null;
        $hvacType = trim((string)($row['hvacType'] ?? '')) ?: null;
        $requestedStatus = ucfirst(strtolower(trim((string)($row['fitmentStatus'] ?? 'Pending'))));
        $source = trim((string)($row['source'] ?? '')) ?: null;
        $notes = trim((string)($row['notes'] ?? '')) ?: null;
        assertItemTextLength($engineCode, 50, 'Kode mesin');
        assertItemTextLength($variant, 100, 'Varian');
        assertItemTextLength($source, 255, 'Sumber data');
        assertItemTextLength($notes, 500, 'Catatan fitment');
        if ($engineType !== null && !in_array($engineType, ['Bensin','Diesel','Hybrid','Listrik'], true)) throw new InvalidArgumentException('Jenis mesin pada kecocokan barang tidak valid');
        if ($transmission !== null && !in_array($transmission, ['MT','AT','CVT','DCT'], true)) throw new InvalidArgumentException('Transmisi pada kecocokan barang tidak valid');
        if ($hvacType !== null && !in_array($hvacType, ['Manual','Digital','Dual Zone'], true)) throw new InvalidArgumentException('Sistem AC pada kecocokan barang tidak valid');
        if (!in_array($requestedStatus, ['Pending','Verified','Rejected'], true)) throw new InvalidArgumentException('Status kecocokan barang tidak valid');
        if ($yearFrom !== null && ($yearFrom < 1900 || $yearFrom > (int)date('Y') + 2)) throw new InvalidArgumentException('Tahun awal kecocokan tidak valid');
        if ($yearTo !== null && ($yearTo < 1900 || $yearTo > (int)date('Y') + 2)) throw new InvalidArgumentException('Tahun akhir kecocokan tidak valid');
        if ($yearFrom !== null && $yearTo !== null && $yearTo < $yearFrom) throw new InvalidArgumentException('Rentang tahun kecocokan tidak valid');
        $existingStatusStmt->execute([$itemId,$brandId,$modelId,$generationId,$yearFrom,$yearTo,$engineCc,$engineType,$engineCode,$variant,$transmission,$hvacType,$source,$notes]);
        $existingStatus = $existingStatusStmt->fetchColumn();
        $fitmentStatus = $canVerifyFitment ? $requestedStatus : ($existingStatus !== false ? (string)$existingStatus : 'Pending');
        $brandCheck->execute([$brandId]);
        if (!$brandCheck->fetchColumn()) throw new InvalidArgumentException('Merek kendaraan pada kecocokan barang tidak valid');
        if ($modelId !== null) {
            $modelCheck->execute([$modelId, $brandId]);
            if (!$modelCheck->fetchColumn()) throw new InvalidArgumentException('Model/tipe kendaraan tidak sesuai dengan merek');
        } elseif ($generationId !== null || $engineCc !== null) {
            throw new InvalidArgumentException('Pilih model kendaraan sebelum generasi atau CC');
        }
        if ($generationId !== null) {
            $generationCheck->execute([$generationId, $modelId]);
            if (!$generationCheck->fetchColumn()) throw new InvalidArgumentException('Generasi kendaraan tidak sesuai dengan model');
        }
        // CC standar bengkel boleh dipakai walau belum tercatat di Master Kendaraan.
        if ($engineCc !== null && $engineCc > 10000) throw new InvalidArgumentException('CC mesin tidak valid');
        $key = implode('|', [$brandId,$modelId??'',$generationId??'',$yearFrom??'',$yearTo??'',$engineCc??'',$engineType??'',$engineCode??'',$variant??'',$transmission??'',$hvacType??'',$fitmentStatus,$source??'',$notes??'']);
        if (isset($seen[$key])) continue;
        $seen[$key] = true;
        $normalizedRows[] = [$itemId,$brandId,$modelId,$generationId,$yearFrom,$yearTo,$engineCc,$engineType,$engineCode,$variant,$transmission,$hvacType,$fitmentStatus,$source,$notes,$position];
    }
    foreach ($protectedFitments as $protectedFitment) {
        $key = implode('|', [$protectedFitment['brand_id'],$protectedFitment['model_id']??'',$protectedFitment['generation_id']??'',$protectedFitment['year_from']??'',$protectedFitment['year_to']??'',$protectedFitment['engine_cc']??'',$protectedFitment['engine_type']??'',$protectedFitment['engine_code']??'',$protectedFitment['variant']??'',$protectedFitment['transmission']??'',$protectedFitment['hvac_type']??'',$protectedFitment['fitment_status'],$protectedFitment['source']??'',$protectedFitment['notes']??'']);
        if (isset($seen[$key])) continue;
        $seen[$key] = true;
        $normalizedRows[] = [$itemId,$protectedFitment['brand_id'],$protectedFitment['model_id'],$protectedFitment['generation_id'],$protectedFitment['year_from'],$protectedFitment['year_to'],$protectedFitment['engine_cc'],$protectedFitment['engine_type'],$protectedFitment['engine_code'],$protectedFitment['variant'],$protectedFitment['transmission'],$protectedFitment['hvac_type'],$protectedFitment['fitment_status'],$protectedFitment['source'],$protectedFitment['notes'],count($normalizedRows)];
    }
    $pdo->prepare("DELETE FROM item_vehicle_compatibilities WHERE item_id=?")->execute([$itemId]);
    foreach ($normalizedRows as $normalizedRow) $insert->execute($normalizedRow);
}

switch ($method) {
    case 'GET':
        $actor = $requestUser ?? requireAuthenticatedUser($pdo);
        $allowedBranchMap = array_fill_keys(getAccessibleBranchIds($pdo, $actor), true);
        $rows = $pdo->query("SELECT * FROM items ORDER BY code")->fetchAll();
        $branchMinimumsByItem = loadItemBranchMinimums($pdo, array_column($rows, 'id'), array_keys($allowedBranchMap));
        $stockTable = $pdo->query("SHOW TABLES LIKE 'branch_item_stocks'")->fetch();
        $stockRows = $stockTable
            ? $pdo->query("SELECT branch_id, item_id, stock, sellable_stock FROM branch_item_stocks")->fetchAll()
            : [];
        $stocksByItem = [];
        foreach ($stockRows as $stockRow) {
            if (!isset($allowedBranchMap[(string)$stockRow['branch_id']])) continue;
            $stocksByItem[$stockRow['item_id']][$stockRow['branch_id']] = [
                'stock' => (int)$stockRow['stock'],
                'sellableStock' => (int)$stockRow['sellable_stock'],
            ];
        }
        $compatibilityRows = $pdo->prepare("SELECT c.brand_id AS brandId,b.name AS brandName,c.model_id AS modelId,m.name AS modelName,c.generation_id AS generationId,g.name AS generationName,c.year_from AS yearFrom,c.year_to AS yearTo,c.engine_cc AS engineCc,c.engine_type AS engineType,c.engine_code AS engineCode,c.variant,c.transmission,c.hvac_type AS hvacType,c.fitment_status AS fitmentStatus,c.source,c.notes FROM item_vehicle_compatibilities c JOIN vehicle_brands b ON b.id=c.brand_id LEFT JOIN vehicle_models m ON m.id=c.model_id LEFT JOIN vehicle_generations g ON g.id=c.generation_id WHERE c.item_id=? ORDER BY c.sort_order,c.id");
        $substitutesByItem = loadItemSubstitutes($pdo);
        foreach ($rows as &$r) {
            $r['substitutes'] = $substitutesByItem[$r['id']] ?? [];
            $r['categoryId'] = $r['category_id'];
            $r['categoryName'] = $r['category_name'];
            $r['productTypeId'] = $r['product_type_id'] ?? null;
            $r['productTypeName'] = $r['product_type_name'] ?? '';
            $r['sellableStock'] = (int)$r['sellable_stock'];
            $r['minimumStock'] = (int)$r['minimum_stock'];
            $r['targetStock'] = isset($r['target_stock']) ? (int)$r['target_stock'] : null;
            $r['branchMinimums'] = $branchMinimumsByItem[$r['id']] ?? [];
            $r['purchasePrice'] = (float)$r['purchase_price'];
            $r['sellingPrice'] = (float)$r['selling_price'];
            $r['isActive'] = (bool)$r['is_active'];
            $r['vehicleBrandId'] = $r['vehicle_brand_id'] ?? null;
            $r['vehicleBrandName'] = $r['vehicle_brand_name'] ?? '';
            $r['itemBrandId'] = $r['item_brand_id'] ?? null;
            $brandLinks=$pdo->prepare("SELECT ivb.vehicle_brand_id,b.name FROM item_vehicle_brands ivb JOIN vehicle_brands b ON b.id=ivb.vehicle_brand_id WHERE ivb.item_id=? ORDER BY ivb.sort_order,b.name");
            $brandLinks->execute([$r['id']]);$linked=$brandLinks->fetchAll();
            if(!$linked && !empty($r['vehicle_brand_id']))$linked=[['vehicle_brand_id'=>$r['vehicle_brand_id'],'name'=>$r['vehicle_brand_name']]];
            $r['vehicleBrandIds']=array_values(array_column($linked,'vehicle_brand_id'));
            $r['vehicleBrandNames']=array_values(array_column($linked,'name'));
            $compatibilityRows->execute([$r['id']]);
            $r['vehicleCompatibilities']=array_map(function($row){
                $row['yearFrom']=$row['yearFrom']!==null?(int)$row['yearFrom']:null;
                $row['yearTo']=$row['yearTo']!==null?(int)$row['yearTo']:null;
                $row['engineCc']=$row['engineCc']!==null?(int)$row['engineCc']:null;
                return $row;
            },$compatibilityRows->fetchAll());
            $r['oemPartNumber'] = $r['oem_part_number'] ?? '';
            $r['alternatePartNumbers'] = $r['alternate_part_numbers'] ?? '';
            $r['technicalNotes'] = $r['technical_notes'] ?? '';
            $r['verificationStatus'] = $r['verification_status'] ?? 'Verified';
            $r['createdBy'] = $r['created_by'] ?? null;
            $r['verifiedBy'] = $r['verified_by'] ?? null;
            $r['mergedIntoItemId'] = $r['merged_into_item_id'] ?? null;
            $r['isQuickService'] = (bool)$r['is_quick_service'];
            $r['receiptDescription'] = $r['receipt_description'] ?? '';
            $r['branchId'] = $r['branch_id'];
            $r['branchStocks'] = $stocksByItem[$r['id']] ?? [];
            // Load group members
            if ($r['type'] === 'Group') {
                $stmt = $pdo->prepare("SELECT * FROM item_group_members WHERE group_item_id = ?");
                $stmt->execute([$r['id']]);
                $members = $stmt->fetchAll();
                $r['groupMembers'] = array_map(function($m) {
                    return [
                        'itemId' => $m['member_item_id'],
                        'itemCode' => $m['member_code'],
                        'itemName' => $m['member_name'],
                        'itemType' => $m['member_type'],
                        'qty' => (int)$m['qty'],
                        'unitPrice' => (float)$m['unit_price'],
                    ];
                }, $members);
            }
        }
        respondSuccess($rows);
        break;

    case 'POST':
        $d = getInput();
        assertItemTextLength($d['oemPartNumber'] ?? '', 100, 'Nomor OEM');
        assertItemTextLength($d['alternatePartNumbers'] ?? '', 500, 'Nomor part alternatif');
        $actor = $requestUser ?? requireAuthenticatedUser($pdo);
        $isProvisional=!empty($d['provisional']);
        $createPermission=authenticatedUserHasPermission($pdo,$actor,'item:create')?'item:create':'receipt:create';
        if(!$isProvisional&&$createPermission!=='item:create')respondError('Hak penerimaan hanya boleh membuat barang sementara',403);
        $branchId = (string)($d['branchId'] ?? '');
        requireAccessibleBranch($pdo, $actor, $branchId);
        $type = (string)($d['type'] ?? '');
        if (!in_array($type, ['Persediaan', 'Jasa', 'Non Persediaan', 'Group'], true)) respondError('Jenis barang/jasa tidak valid', 422);
        if (trim((string)($d['name'] ?? '')) === '') respondError('Nama wajib diisi', 422);
        $barcode = trim((string)($d['barcode'] ?? ''));
        if ($barcode !== '') {
            $check = $pdo->prepare("SELECT id, name FROM items WHERE barcode = ? LIMIT 1");
            $check->execute([$barcode]);
            if ($duplicate = $check->fetch()) respondError("Barcode sudah dipakai oleh {$duplicate['name']}", 409);
        }
        $pdo->beginTransaction();
        try {
            lockInventoryMutation($pdo);
            $authorization=lockInventoryMutationAuthorization($pdo,$actor,$createPermission);
            $actor=$authorization['actor'];
            assertLockedInventoryBranchAccess($authorization,$branchId);
            $categoryStmt=$pdo->prepare("SELECT id,code,name,is_active FROM item_categories WHERE id=? FOR UPDATE");
            $categoryStmt->execute([(string)($d['categoryId']??'')]);$category=$categoryStmt->fetch();
            if(!$category||!(bool)$category['is_active'])throw new InvalidArgumentException('Kategori wajib dipilih dari kategori aktif');
            $productTypeId=in_array($type,['Jasa','Group'],true)?'':trim((string)($d['productTypeId']??''));$productType=null;
            if($productTypeId!==''){$productTypeStmt=$pdo->prepare("SELECT id,name,category_id FROM item_product_types WHERE id=? AND is_active=1");$productTypeStmt->execute([$productTypeId]);$productType=$productTypeStmt->fetch();if(!$productType)throw new InvalidArgumentException('Jenis barang tidak valid');if(!empty($productType['category_id'])&&(string)$productType['category_id']!==(string)$category['id'])throw new InvalidArgumentException('Jenis barang tidak sesuai dengan kategori');}
            $name=strtoupper(trim((string)$d['name']));
            $brand=in_array($type,['Jasa','Group'],true)?'':strtoupper(trim((string)($d['brand']??'')));
            $vehicleBrandIds=in_array($type,['Jasa','Group'],true)?[]:array_values(array_unique(array_filter(array_map('strval',(array)($d['vehicleBrandIds']??[])))));
            if(!$vehicleBrandIds&&!in_array($type,['Jasa','Group'],true)){
                $universalVehicleBrand=resolveUniversalVehicleBrand($pdo);
                $vehicleBrandIds=[(string)$universalVehicleBrand['id']];
            }
            $vehicleBrandId=in_array($type,['Jasa','Group'],true)?'':(string)($vehicleBrandIds[0]??($d['vehicleBrandId']??''));
            $primaryVehicleBrand=null;
            if($vehicleBrandId!==''){
                $vehicleBrandStmt=$pdo->prepare("SELECT id,name,item_code FROM vehicle_brands WHERE id=?");
                $vehicleBrandStmt->execute([$vehicleBrandId]);
                $primaryVehicleBrand=$vehicleBrandStmt->fetch();
                if(!$primaryVehicleBrand) throw new InvalidArgumentException('Merek kendaraan tidak valid');
            }
            $vehicleBrandStmt=$pdo->prepare("SELECT id,name,item_code FROM vehicle_brands WHERE id=?");
            $unit=$type==='Jasa'?'JASA':($type==='Group'?'PAKET':strtoupper(trim((string)($d['unit']??'PCS'))));
            $quickService=in_array($type,['Jasa','Group'],true)?(int)!empty($d['isQuickService']):0;
            $normalizedBarcode=in_array($type,['Jasa','Group'],true)?null:($barcode!==''?$barcode:null);
            $nameCheck=$pdo->prepare("SELECT id FROM items WHERE UPPER(TRIM(name))=? LIMIT 1");$nameCheck->execute([$name]);
            if($nameCheck->fetch())throw new InvalidArgumentException("Nama {$name} sudah digunakan");
            $code=!empty($d['autoCode'])?nextAutomaticItemCode($pdo,(string)$category['code'],(string)$category['name'],(string)($primaryVehicleBrand['item_code']??'01'),$type):strtoupper(trim((string)($d['code']??'')));
            if($code==='')throw new InvalidArgumentException('Kode barang/jasa wajib diisi');
            $codeCheck=$pdo->prepare("SELECT id FROM items WHERE code=? LIMIT 1");$codeCheck->execute([$code]);
            if($codeCheck->fetch())throw new InvalidArgumentException("Kode {$code} sudah digunakan");
            if($type==='Group'&&empty($d['groupMembers']))throw new InvalidArgumentException('Group/Paket wajib memiliki minimal satu komponen');
            $itemId = $d['id'] ?? generateId();
            $minimumStock = $type === 'Persediaan'
                ? parseBoundedDecimalInteger($d['minimumStock'] ?? 0, '0', '2147483647', 'Stok minimum') : 0;
            $targetStock = $type === 'Persediaan' && isset($d['targetStock']) && $d['targetStock'] !== ''
                ? parseBoundedDecimalInteger($d['targetStock'], '0', '2147483647', 'Target stok') : null;
            $stmt = $pdo->prepare("INSERT INTO items (id, code, name, category_id, category_name, product_type_id, product_type_name, type, brand, item_brand_id, vehicle_brand_id, vehicle_brand_name, unit, stock, sellable_stock, minimum_stock, target_stock, purchase_price, selling_price, is_active, verification_status, created_by, verified_by, is_quick_service, description, receipt_description, barcode, oem_part_number, alternate_part_numbers, technical_notes, branch_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
            $stmt->execute([
                $itemId, $code, $name,
                $category['id'], $category['name'], $productType['id']??null, $productType['name']??null,
                $type, $brand, $d['itemBrandId']??null, $primaryVehicleBrand['id'] ?? null, $primaryVehicleBrand['name'] ?? null, $unit,
                0, 0, $minimumStock, $targetStock,
                0, max(0, (float)($d['sellingPrice'] ?? 0)),
                $d['isActive'] ?? 1, $isProvisional?'Pending':'Verified', $actor['id']??null, $isProvisional?null:($actor['id']??null), $quickService,
                $d['description'] ?? '', $d['receiptDescription'] ?? '',
                $normalizedBarcode,
                trim((string)($d['oemPartNumber'] ?? '')) ?: null,
                trim((string)($d['alternatePartNumbers'] ?? '')) ?: null,
                trim((string)($d['technicalNotes'] ?? '')) ?: null,
                $branchId
            ]);
            if($vehicleBrandIds){
                $link=$pdo->prepare("INSERT IGNORE INTO item_vehicle_brands(item_id,vehicle_brand_id,sort_order) VALUES(?,?,?)");
                foreach($vehicleBrandIds as $position=>$linkedBrandId){
                    $vehicleBrandStmt->execute([$linkedBrandId]);
                    if(!$vehicleBrandStmt->fetch())throw new InvalidArgumentException('Merek kendaraan tidak valid');
                    $link->execute([$itemId,$linkedBrandId,$position]);
                }
            }
            if($type==='Persediaan'&&array_key_exists('branchMinimums',$d)){
                $minimumBranchIds=getAccessibleBranchIds($pdo,$actor);
                replaceItemBranchMinimums($pdo,(string)$itemId,parseItemBranchMinimums($d['branchMinimums'],$minimumBranchIds),$minimumBranchIds);
            }
            if($primaryVehicleBrand)replaceItemVehicleCompatibilities($pdo,$itemId,(array)($d['vehicleCompatibilities']??[]),(string)$primaryVehicleBrand['id'],authenticatedUserIsOwnerOrAdministrator($pdo,$actor));
            if(!in_array($type,['Jasa','Group'],true))replaceItemSubstitutes($pdo,(string)$itemId,(array)($d['substitutes']??[]));

            $stockStmt = $pdo->prepare("
                INSERT INTO branch_item_stocks (branch_id, item_id, stock, sellable_stock)
                VALUES (?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE stock = VALUES(stock), sellable_stock = VALUES(sellable_stock)
            ");
            $stockStmt->execute([
                $branchId, $itemId, 0, 0,
            ]);
            $warehouseStock = $pdo->prepare("
                INSERT INTO warehouse_stocks (warehouse_id,item_id,quantity,reserved_quantity)
                VALUES (?,?,?,?)
                ON DUPLICATE KEY UPDATE quantity=VALUES(quantity),reserved_quantity=VALUES(reserved_quantity)
            ");
            $warehouseStock->execute([defaultWarehouseId($pdo,$branchId),$itemId,0,0]);

            // Insert group members
            if (($d['type'] ?? '') === 'Group' && !empty($d['groupMembers'])) {
                $memStmt = $pdo->prepare("INSERT INTO item_group_members (group_item_id, member_item_id, member_code, member_name, member_type, qty, unit_price) VALUES (?, ?, ?, ?, ?, ?, ?)");
                $memberCheck = $pdo->prepare("SELECT code,name,type,selling_price FROM items WHERE id=? AND is_active=1");
                $seenMembers = [];
                foreach ($d['groupMembers'] as $m) {
                    $memberId = (string)($m['itemId'] ?? '');
                    if ($memberId === '' || $memberId === $itemId || isset($seenMembers[$memberId])) throw new InvalidArgumentException('Komponen paket tidak valid atau duplikat');
                    $memberCheck->execute([$memberId]);
                    $member = $memberCheck->fetch();
                    if (!$member || $member['type'] === 'Group') throw new InvalidArgumentException('Komponen paket harus barang/jasa aktif dan bukan paket lain');
                    $qty = max(1, (int)($m['qty'] ?? 1));
                    $memStmt->execute([$itemId, $memberId, $member['code'], $member['name'], $member['type'], $qty, max(0, (float)$member['selling_price'])]);
                    $seenMembers[$memberId] = true;
                }
            }
            $pdo->commit();
            respondSuccess(['id' => $itemId, 'code'=>$code], 'Barang/Jasa ditambahkan');
        } catch (InvalidArgumentException | DomainException $e) {
            $pdo->rollBack();
            respondError($e->getMessage(), transactionExceptionStatus($e,422));
        } catch (Throwable $e) {
            $pdo->rollBack();
            respondError('Gagal menambah item', 500, $e->getMessage());
        }
        break;

    case 'PUT':
        if (!$id) respondError('ID required');
        $d = getInput();
        if ($action === 'image') {
            // Foto barang: izin item:edit sudah diperiksa router. Isi kosong = hapus foto.
            try {
                $url = saveItemImage($pdo, (string)$id, isset($d['image']) ? (string)$d['image'] : null);
            } catch (InvalidArgumentException $e) {
                respondError($e->getMessage(), 422);
            } catch (DomainException $e) {
                respondError($e->getMessage(), 404);
            } catch (Throwable $e) {
                error_log('item image failed: ' . $e->getMessage());
                respondError('Foto barang gagal disimpan', 500);
            }
            respondSuccess(['imageUrl' => $url], 'Foto barang disimpan');
        }
        assertItemTextLength($d['oemPartNumber'] ?? '', 100, 'Nomor OEM');
        assertItemTextLength($d['alternatePartNumbers'] ?? '', 500, 'Nomor part alternatif');
        $actor = $requestUser ?? requireAuthenticatedUser($pdo);
        if (in_array((string)($d['action']??''), ['verify','merge'], true)) {
            if($d['action']==='verify'){
                $pdo->beginTransaction();
                try {
                    lockInventoryMutation($pdo);
                    $authorization=lockInventoryMutationAuthorization($pdo,$actor,'item:edit');
                    assertLockedInventoryOwnerOrAdministrator($authorization);
                    $actor=$authorization['actor'];
                    $pendingStmt=$pdo->prepare("SELECT id FROM items WHERE id=? AND verification_status='Pending' FOR UPDATE");$pendingStmt->execute([$id]);
                    if(!$pendingStmt->fetchColumn())throw new InvalidArgumentException('Barang tidak ditemukan atau sudah tidak menunggu verifikasi');
                    $pdo->prepare("UPDATE items SET verification_status='Verified',verified_by=? WHERE id=?")->execute([$actor['id']??null,$id]);
                    $pdo->prepare("INSERT INTO item_verification_audit(item_id,action,user_id,user_name) VALUES (?,'Verified',?,?)")->execute([$id,$actor['id']??null,$actor['name']??$actor['username']??'']);
                    $pdo->commit();respondSuccess(null,'Barang berhasil diverifikasi');
                } catch (DomainException $e) {
                    if($pdo->inTransaction())$pdo->rollBack();respondError($e->getMessage(),$e->getCode()?:403);
                } catch (InvalidArgumentException $e) {
                    if($pdo->inTransaction())$pdo->rollBack();respondError($e->getMessage(),422);
                } catch (Throwable $e) {
                    if($pdo->inTransaction())$pdo->rollBack();error_log('item verification failed: '.$e->getMessage());respondError('Verifikasi barang gagal',500);
                }
            }
            $isAdmin=!empty($actor['is_owner']);
            if(!$isAdmin){
                $roleStmt=$pdo->prepare("SELECT name FROM roles WHERE id=? LIMIT 1");$roleStmt->execute([$actor['role_id']??'']);$roleName=(string)($roleStmt->fetchColumn()?:'');
                $isAdmin=strtolower(trim($roleName))==='administrator';
            }
            if(!$isAdmin)respondError('Verifikasi barang hanya untuk Owner atau Administrator',403);
            $targetId=(string)($d['targetItemId']??'');
            if($targetId===''||$targetId===$id)respondError('Barang tujuan penggabungan tidak valid',422);
            $pdo->beginTransaction();
            try{
                lockInventoryMutation($pdo);
                $authorization=lockInventoryMutationAuthorization($pdo,$actor,'item:edit');
                assertLockedInventoryOwnerOrAdministrator($authorization);
                $actor=$authorization['actor'];
                $sourceStmt=$pdo->prepare("SELECT * FROM items WHERE id=? AND verification_status='Pending' FOR UPDATE");$sourceStmt->execute([$id]);$source=$sourceStmt->fetch();
                $targetStmt=$pdo->prepare("SELECT * FROM items WHERE id=? AND is_active=1 AND verification_status='Verified' FOR UPDATE");$targetStmt->execute([$targetId]);$target=$targetStmt->fetch();
                if(!$source||!$target)throw new InvalidArgumentException('Barang asal Pending atau barang tujuan terverifikasi tidak ditemukan');
                if((string)$source['type']!==(string)$target['type'])throw new InvalidArgumentException('Jenis barang asal dan tujuan penggabungan harus sama');
                $sourceStockStmt=$pdo->prepare("SELECT item_id FROM warehouse_stocks WHERE item_id=? AND (quantity<>0 OR reserved_quantity<>0) LIMIT 1 FOR UPDATE");
                $sourceStockStmt->execute([$id]);
                $sourceBranchStockStmt=$pdo->prepare("SELECT item_id FROM branch_item_stocks WHERE item_id=? AND (stock<>0 OR sellable_stock<>0) LIMIT 1 FOR UPDATE");
                $sourceBranchStockStmt->execute([$id]);
                $usageQueries=[
                    "SELECT item_id FROM stock_movements WHERE item_id=? LIMIT 1 FOR UPDATE",
                    "SELECT item_id FROM stock_adjustment_items WHERE item_id=? LIMIT 1 FOR UPDATE",
                    "SELECT item_id FROM stock_count_result_items WHERE item_id=? LIMIT 1 FOR UPDATE",
                    "SELECT item_id FROM goods_receipt_items WHERE item_id=? LIMIT 1 FOR UPDATE",
                    "SELECT item_id FROM purchase_invoice_items WHERE item_id=? LIMIT 1 FOR UPDATE",
                    "SELECT item_id FROM work_order_services WHERE item_id=? LIMIT 1 FOR UPDATE",
                    "SELECT item_id FROM sales_invoice_items WHERE item_id=? LIMIT 1 FOR UPDATE",
                ];
                $sourceWasUsed=(bool)$sourceStockStmt->fetchColumn()||(bool)$sourceBranchStockStmt->fetchColumn();
                foreach($usageQueries as $usageSql){$usageStmt=$pdo->prepare($usageSql);$usageStmt->execute([$id]);if($usageStmt->fetchColumn()){$sourceWasUsed=true;break;}}
                if($sourceWasUsed)throw new DomainException('Barang asal sudah pernah digunakan dan tidak dapat digabungkan',409);
                $pdo->prepare("DELETE FROM warehouse_stocks WHERE item_id=?")->execute([$id]);
                $pdo->prepare("DELETE FROM branch_item_stocks WHERE item_id=?")->execute([$id]);
                if(in_array((string)$target['type'],['Jasa','Group'],true)){
                    $pdo->prepare("DELETE FROM item_vehicle_compatibilities WHERE item_id=?")->execute([$targetId]);
                    $pdo->prepare("DELETE FROM item_vehicle_brands WHERE item_id=?")->execute([$targetId]);
                }else{
                    $pdo->prepare("INSERT IGNORE INTO item_vehicle_brands(item_id,vehicle_brand_id,sort_order) SELECT ?,vehicle_brand_id,sort_order FROM item_vehicle_brands WHERE item_id=?")->execute([$targetId,$id]);
                    $pdo->prepare("INSERT INTO item_vehicle_compatibilities(item_id,brand_id,model_id,generation_id,year_from,year_to,engine_cc,engine_type,engine_code,variant,transmission,hvac_type,fitment_status,source,notes,sort_order) SELECT ?,s.brand_id,s.model_id,s.generation_id,s.year_from,s.year_to,s.engine_cc,s.engine_type,s.engine_code,s.variant,s.transmission,s.hvac_type,s.fitment_status,s.source,s.notes,s.sort_order FROM item_vehicle_compatibilities s WHERE s.item_id=? AND NOT EXISTS(SELECT 1 FROM item_vehicle_compatibilities t WHERE t.item_id=? AND t.brand_id=s.brand_id AND t.model_id<=>s.model_id AND t.generation_id<=>s.generation_id AND t.year_from<=>s.year_from AND t.year_to<=>s.year_to AND t.engine_cc<=>s.engine_cc AND t.engine_type<=>s.engine_type AND t.engine_code<=>s.engine_code AND t.variant<=>s.variant AND t.transmission<=>s.transmission AND t.hvac_type<=>s.hvac_type AND t.fitment_status=s.fitment_status AND t.source<=>s.source AND t.notes<=>s.notes)")->execute([$targetId,$id,$targetId]);
                }
                $pdo->prepare("DELETE FROM item_vehicle_compatibilities WHERE item_id=?")->execute([$id]);
                $pdo->prepare("DELETE FROM item_vehicle_brands WHERE item_id=?")->execute([$id]);
                mergeItemSubstitutes($pdo,(string)$id,$targetId);
                $mergedOem=trim((string)($target['oem_part_number']??''))?:trim((string)($source['oem_part_number']??''));
                $partNumberCandidates=preg_split('/\s*,\s*/',implode(',',[(string)($target['alternate_part_numbers']??''),(string)($source['oem_part_number']??''),(string)($source['alternate_part_numbers']??'')]))?:[];
                $mergedPartNumbers=[];$seenPartNumbers=[];foreach($partNumberCandidates as $partNumber){$partNumber=trim($partNumber);$key=strtoupper($partNumber);if($partNumber===''||$key===strtoupper($mergedOem)||isset($seenPartNumbers[$key]))continue;$seenPartNumbers[$key]=true;$mergedPartNumbers[]=$partNumber;}
                $boundedPartNumbers=[];$overflowPartNumbers=[];foreach($mergedPartNumbers as $partNumber){$candidateAlternatePartNumbers=implode(', ',[...$boundedPartNumbers,$partNumber]);if(strlen($candidateAlternatePartNumbers) <= 500)$boundedPartNumbers[]=$partNumber;else $overflowPartNumbers[]=$partNumber;}
                $candidateAlternatePartNumbers=$boundedPartNumbers?implode(', ',$boundedPartNumbers):null;
                $technicalNotes=array_values(array_unique(array_filter([trim((string)($target['technical_notes']??'')),trim((string)($source['technical_notes']??''))])));
                if($overflowPartNumbers)$technicalNotes[]='Nomor part tambahan: '.implode(', ',$overflowPartNumbers);
                $sourceProductTypeId=((string)($target['category_id']??'')===(string)($source['category_id']??''))?($source['product_type_id']??null):null;
                $sourceProductTypeName=$sourceProductTypeId?($source['product_type_name']??null):null;
                $pdo->prepare("UPDATE items SET product_type_id=COALESCE(product_type_id,?),product_type_name=COALESCE(product_type_name,?),oem_part_number=?,alternate_part_numbers=?,technical_notes=? WHERE id=?")->execute([$sourceProductTypeId,$sourceProductTypeName,$mergedOem?:null,$candidateAlternatePartNumbers,$technicalNotes?implode("\n",$technicalNotes):null,$targetId]);
                $pdo->prepare("UPDATE items SET is_active=0,verification_status='Merged',merged_into_item_id=?,verified_by=?,stock=0,sellable_stock=0 WHERE id=?")->execute([$targetId,$actor['id']??null,$id]);
                $pdo->prepare("UPDATE items SET stock=(SELECT COALESCE(SUM(stock),0) FROM branch_item_stocks WHERE item_id=?),sellable_stock=(SELECT COALESCE(SUM(sellable_stock),0) FROM branch_item_stocks WHERE item_id=?) WHERE id=?")->execute([$targetId,$targetId,$targetId]);
                $pdo->prepare("INSERT INTO item_verification_audit(item_id,action,target_item_id,user_id,user_name) VALUES (?,'Merged',?,?,?)")->execute([$id,$targetId,$actor['id']??null,$actor['name']??$actor['username']??'']);
                $pdo->commit();respondSuccess(null,'Barang duplikat belum terpakai berhasil digabungkan');
            }catch(InvalidArgumentException | DomainException $e){if($pdo->inTransaction())$pdo->rollBack();error_log('item merge failed: '.$e->getMessage());respondError($e->getMessage(),transactionExceptionStatus($e,422));
            }catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();error_log('item merge failed: '.$e->getMessage());respondError('Penggabungan barang gagal disimpan. Silakan muat ulang dan coba lagi.',500);}
        }
        $type = (string)($d['type'] ?? '');
        if (!in_array($type, ['Persediaan', 'Jasa', 'Non Persediaan', 'Group'], true)) respondError('Jenis barang/jasa tidak valid', 422);
        if (trim((string)($d['code'] ?? '')) === '' || trim((string)($d['name'] ?? '')) === '') respondError('Kode dan nama wajib diisi', 422);
        $barcode = trim((string)($d['barcode'] ?? ''));
        if ($barcode !== '') {
            $check = $pdo->prepare("SELECT id, name FROM items WHERE barcode = ? AND id <> ? LIMIT 1");
            $check->execute([$barcode, $id]);
            if ($duplicate = $check->fetch()) respondError("Barcode sudah dipakai oleh {$duplicate['name']}", 409);
        }
        $pdo->beginTransaction();
        try {
            lockInventoryMutation($pdo);
            $authorization=lockInventoryMutationAuthorization($pdo,$actor,'item:edit');
            $actor=$authorization['actor'];
            $currentStmt=$pdo->prepare("SELECT * FROM items WHERE id=? FOR UPDATE");$currentStmt->execute([$id]);$current=$currentStmt->fetch();
            if(!$current)throw new InvalidArgumentException('Barang/Jasa tidak ditemukan');
            $canVerifyFitment=authenticatedUserIsOwnerOrAdministrator($pdo,$actor);
            if(in_array($type,['Jasa','Group'],true)&&!$canVerifyFitment){
                $protectedFitmentCountStmt=$pdo->prepare("SELECT COUNT(*) FROM item_vehicle_compatibilities WHERE item_id=? AND fitment_status IN ('Verified','Rejected')");
                $protectedFitmentCountStmt->execute([$id]);
                $protectedFitmentCount=(int)$protectedFitmentCountStmt->fetchColumn();
                if($protectedFitmentCount>0)throw new DomainException('Keputusan kecocokan terverifikasi hanya dapat dihapus oleh Owner atau Administrator',403);
            }
            $categoryStmt=$pdo->prepare("SELECT id,code,name,is_active FROM item_categories WHERE id=?");$categoryStmt->execute([(string)($d['categoryId']??'')]);$category=$categoryStmt->fetch();
            if(!$category||!(bool)$category['is_active'])throw new InvalidArgumentException('Kategori wajib dipilih dari kategori aktif');
            $productTypeId=in_array($type,['Jasa','Group'],true)?'':trim((string)($d['productTypeId']??''));$productType=null;
            if($productTypeId!==''){$productTypeStmt=$pdo->prepare("SELECT id,name,category_id FROM item_product_types WHERE id=? AND is_active=1");$productTypeStmt->execute([$productTypeId]);$productType=$productTypeStmt->fetch();if(!$productType)throw new InvalidArgumentException('Jenis barang tidak valid');if(!empty($productType['category_id'])&&(string)$productType['category_id']!==(string)$category['id'])throw new InvalidArgumentException('Jenis barang tidak sesuai dengan kategori');}
            $name=strtoupper(trim((string)$d['name']));
            $brand=in_array($type,['Jasa','Group'],true)?'':strtoupper(trim((string)($d['brand']??'')));
            $vehicleBrandIds=in_array($type,['Jasa','Group'],true)?[]:array_values(array_unique(array_filter(array_map('strval',(array)($d['vehicleBrandIds']??[])))));
            if(!$vehicleBrandIds&&!in_array($type,['Jasa','Group'],true)){
                $universalVehicleBrand=resolveUniversalVehicleBrand($pdo);
                $vehicleBrandIds=[(string)$universalVehicleBrand['id']];
            }
            $primaryBrandId=in_array($type,['Jasa','Group'],true)?'':(string)($vehicleBrandIds[0]??($d['vehicleBrandId']??''));
            $primaryBrand=$pdo->prepare("SELECT id,name FROM vehicle_brands WHERE id=? AND is_active=1");
            $primaryBrandRow=null;
            if($primaryBrandId!==''){
                $primaryBrand->execute([$primaryBrandId]);
                $primaryBrandRow=$primaryBrand->fetch();
                if(!$primaryBrandRow)throw new InvalidArgumentException('Merek kendaraan tidak valid');
            }
            $unit=$type==='Jasa'?'JASA':($type==='Group'?'PAKET':strtoupper(trim((string)($d['unit']??'PCS'))));
            $quickService=in_array($type,['Jasa','Group'],true)?(int)!empty($d['isQuickService']):0;
            $normalizedBarcode=in_array($type,['Jasa','Group'],true)?null:($barcode!==''?$barcode:null);
            $nameCheck=$pdo->prepare("SELECT id FROM items WHERE UPPER(TRIM(name))=? AND id<>? LIMIT 1");$nameCheck->execute([$name,$id]);
            if($nameCheck->fetch())throw new InvalidArgumentException("Nama {$name} sudah digunakan");
            if($type==='Group'&&empty($d['groupMembers']))throw new InvalidArgumentException('Group/Paket wajib memiliki minimal satu komponen');
            if($type!==(string)$current['type']){
                $usageSql="SELECT (SELECT COUNT(*) FROM work_order_services WHERE item_id=?)+(SELECT COUNT(*) FROM sales_invoice_items WHERE item_id=?)+(SELECT COUNT(*) FROM goods_receipt_items WHERE item_id=?)+(SELECT COUNT(*) FROM purchase_invoice_items WHERE item_id=?)+(SELECT COUNT(*) FROM item_group_members WHERE member_item_id=?)+(SELECT COUNT(*) FROM branch_item_stocks WHERE item_id=? AND stock<>0)+(SELECT COUNT(*) FROM warehouse_stocks WHERE item_id=? AND quantity<>0)";
                $usage=$pdo->prepare($usageSql);$usage->execute([$id,$id,$id,$id,$id,$id,$id]);
                if((int)$usage->fetchColumn()>0)throw new InvalidArgumentException('Jenis item tidak dapat diubah karena sudah memiliki stok atau histori transaksi');
            }
            // Harga beli dan saldo stok hanya boleh berubah melalui transaksi
            // penerimaan, pembelian, atau penyesuaian persediaan.
            $minimumStock = $type === 'Persediaan'
                ? parseBoundedDecimalInteger(array_key_exists('minimumStock', $d) ? $d['minimumStock'] : $current['minimum_stock'], '0', '2147483647', 'Stok minimum') : 0;
            $rawTarget = array_key_exists('targetStock', $d) ? $d['targetStock'] : ($current['target_stock'] ?? null);
            $targetStock = $type === 'Persediaan' && $rawTarget !== null && $rawTarget !== ''
                ? parseBoundedDecimalInteger($rawTarget, '0', '2147483647', 'Target stok') : null;
            $stmt = $pdo->prepare("UPDATE items SET code=?, name=?, category_id=?, category_name=?, product_type_id=?, product_type_name=?, type=?, brand=?, item_brand_id=?, vehicle_brand_id=?, vehicle_brand_name=?, unit=?, selling_price=?, is_active=?, is_quick_service=?, description=?, receipt_description=?, barcode=?, oem_part_number=?, alternate_part_numbers=?, technical_notes=?, minimum_stock=?, target_stock=? WHERE id=?");
            $stmt->execute([
                $current['code'], $name,
                $category['id'], $category['name'], $productType['id']??null, $productType['name']??null,
                $type, $brand, $d['itemBrandId']??null,$primaryBrandRow['id']??null,$primaryBrandRow['name']??null,$unit,
                max(0, (float)($d['sellingPrice'] ?? 0)),
                $d['isActive'] ?? 1, $quickService,
                $d['description'] ?? '', $d['receiptDescription'] ?? '',
                $normalizedBarcode,
                trim((string)($d['oemPartNumber'] ?? '')) ?: null,
                trim((string)($d['alternatePartNumbers'] ?? '')) ?: null,
                trim((string)($d['technicalNotes'] ?? '')) ?: null,
                $minimumStock,
                $targetStock,
                $id
            ]);
            $pdo->prepare("DELETE FROM item_vehicle_brands WHERE item_id=?")->execute([$id]);
            if($vehicleBrandIds){
                $link=$pdo->prepare("INSERT INTO item_vehicle_brands(item_id,vehicle_brand_id,sort_order) VALUES(?,?,?)");
                foreach($vehicleBrandIds as $position=>$linkedBrandId){
                    $primaryBrand->execute([$linkedBrandId]);
                    if(!$primaryBrand->fetch())throw new InvalidArgumentException('Merek kendaraan tidak valid');
                    $link->execute([$id,$linkedBrandId,$position]);
                }
            }
            if($type!=='Persediaan'||array_key_exists('branchMinimums',$d)){
                $minimumBranchIds=getAccessibleBranchIds($pdo,$actor);
                replaceItemBranchMinimums($pdo,(string)$id,$type==='Persediaan'?parseItemBranchMinimums($d['branchMinimums'],$minimumBranchIds):[],$minimumBranchIds);
            }
            if($primaryBrandRow&&array_key_exists('vehicleCompatibilities',$d))replaceItemVehicleCompatibilities($pdo,$id,(array)$d['vehicleCompatibilities'],(string)$primaryBrandRow['id'],$canVerifyFitment);
            elseif(!$primaryBrandRow)$pdo->prepare("DELETE FROM item_vehicle_compatibilities WHERE item_id=?")->execute([$id]);

            if(in_array($type,['Jasa','Group'],true))replaceItemSubstitutes($pdo,(string)$id,[]);
            elseif(array_key_exists('substitutes',$d))replaceItemSubstitutes($pdo,(string)$id,(array)$d['substitutes']);

            // Refresh group members
            $pdo->prepare("DELETE FROM item_group_members WHERE group_item_id = ?")->execute([$id]);
            if (($d['type'] ?? '') === 'Group' && !empty($d['groupMembers'])) {
                $memStmt = $pdo->prepare("INSERT INTO item_group_members (group_item_id, member_item_id, member_code, member_name, member_type, qty, unit_price) VALUES (?, ?, ?, ?, ?, ?, ?)");
                $memberCheck = $pdo->prepare("SELECT code,name,type,selling_price FROM items WHERE id=? AND is_active=1");
                $seenMembers = [];
                foreach ($d['groupMembers'] as $m) {
                    $memberId = (string)($m['itemId'] ?? '');
                    if ($memberId === '' || $memberId === $id || isset($seenMembers[$memberId])) throw new InvalidArgumentException('Komponen paket tidak valid atau duplikat');
                    $memberCheck->execute([$memberId]);
                    $member = $memberCheck->fetch();
                    if (!$member || $member['type'] === 'Group') throw new InvalidArgumentException('Komponen paket harus barang/jasa aktif dan bukan paket lain');
                    $qty = max(1, (int)($m['qty'] ?? 1));
                    $memStmt->execute([$id, $memberId, $member['code'], $member['name'], $member['type'], $qty, max(0, (float)$member['selling_price'])]);
                    $seenMembers[$memberId] = true;
                }
            }
            $pdo->commit();
            respondSuccess(null, 'Item diupdate');
        } catch (DomainException | InvalidArgumentException $e) {
            $pdo->rollBack();
            respondError($e->getMessage(), transactionExceptionStatus($e,422));
        } catch (Throwable $e) {
            $pdo->rollBack();
            respondError('Gagal update item', 500, $e->getMessage());
        }
        break;

    case 'DELETE':
        if (!$id) respondError('ID required');
        $actor = $requestUser ?? requireAuthenticatedUser($pdo);
        $pdo->beginTransaction();
        try {
            lockInventoryMutation($pdo);
            $authorization=lockInventoryMutationAuthorization($pdo,$actor,'item:delete');
            $actor=$authorization['actor'];
            $deleteItemLockStmt = $pdo->prepare("SELECT id FROM items WHERE id=? FOR UPDATE");
            $deleteItemLockStmt->execute([$id]);
            if (!$deleteItemLockStmt->fetchColumn()) throw new DomainException('Barang/jasa tidak ditemukan',404);

            $deleteProtectedFitmentStmt = $pdo->prepare("SELECT COUNT(*) FROM item_vehicle_compatibilities WHERE item_id=? AND fitment_status IN ('Verified','Rejected')");
            $deleteProtectedFitmentStmt->execute([$id]);
            $deleteProtectedFitmentCount = (int)$deleteProtectedFitmentStmt->fetchColumn();
            if ($deleteProtectedFitmentCount > 0 && !authenticatedUserIsOwnerOrAdministrator($pdo,$actor)) {
                throw new DomainException('Item dengan keputusan kecocokan terverifikasi hanya dapat dihapus oleh Owner atau Administrator',403);
            }

            // Sebutkan dokumen yang memakai barang ini. Baris tanpa dokumen induk tidak menghalangi penghapusan.
            // COLLATE menjaga JOIN pada database lama yang kolasi tabelnya berbeda.
            $references = [
                'Order Kerja' => ['work_order_services', 'item_id', 'work_orders', 'wo_id', 'wo_number'],
                'Faktur Penjualan' => ['sales_invoice_items', 'item_id', 'sales_invoices', 'invoice_id', 'invoice_number'],
                'Penerimaan Barang' => ['goods_receipt_items', 'item_id', 'goods_receipts', 'receipt_id', 'receipt_number'],
                'Faktur Pembelian' => ['purchase_invoice_items', 'item_id', 'purchase_invoices', 'invoice_id', 'invoice_number'],
                'Paket' => ['item_group_members', 'member_item_id', 'items', 'group_item_id', 'code'],
            ];
            $usedIn = [];
            foreach ($references as $label => [$table, $column, $parent, $parentKey, $numberColumn]) {
                $check = $pdo->prepare("SELECT DISTINCT p.{$numberColumn} FROM {$table} c JOIN {$parent} p ON p.id COLLATE utf8mb4_unicode_ci=c.{$parentKey} COLLATE utf8mb4_unicode_ci WHERE c.{$column}=? ORDER BY p.{$numberColumn}");
                $check->execute([$id]);
                $numbers = $check->fetchAll(PDO::FETCH_COLUMN);
                if (!$numbers) continue;
                $more = count($numbers) - 5;
                $usedIn[] = $label . ' ' . implode(', ', array_slice($numbers, 0, 5)) . ($more > 0 ? " (+{$more} lainnya)" : '');
            }
            if ($usedIn) throw new DomainException('Barang/jasa sudah dipakai di: ' . implode('; ', $usedIn) . '. Nonaktifkan agar histori transaksi tetap utuh.',409);
            $pdo->prepare("DELETE FROM item_vehicle_compatibilities WHERE item_id=?")->execute([$id]);
            $pdo->prepare("DELETE FROM item_vehicle_brands WHERE item_id=?")->execute([$id]);
            deleteItemSubstitutes($pdo,(string)$id);
            $imageRow=$pdo->prepare("SELECT image_path FROM items WHERE id=?");$imageRow->execute([$id]);$oldImage=$imageRow->fetchColumn();
            $pdo->prepare("DELETE FROM items WHERE id=?")->execute([$id]);
            $pdo->commit();
            deleteItemImageFile($oldImage?:null);
        } catch (DomainException $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            respondError($e->getMessage(),transactionExceptionStatus($e,422));
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            respondError('Item gagal dihapus',500,$e->getMessage());
        }
        respondSuccess(null, 'Item dihapus');
        break;

    default: respondError('Method not allowed', 405);
}
