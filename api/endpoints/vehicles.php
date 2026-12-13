<?php
require_once __DIR__ . '/../customer-document-identity.php';
runVersionedApiBootstrap($pdo, 'vehicle_fitment_profile_20260902_v1', static function(PDO $pdo): void {
    $pdo->exec("ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS generation_id VARCHAR(64) NULL AFTER model_id");
    $pdo->exec("ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS generation_name VARCHAR(100) NOT NULL DEFAULT '' AFTER generation_id");
    $pdo->exec("ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS engine_cc SMALLINT UNSIGNED NULL AFTER generation_name");
    $pdo->exec("ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS engine_type VARCHAR(20) NULL AFTER engine_cc");
    $pdo->exec("ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS engine_code VARCHAR(50) NULL AFTER engine_type");
    $pdo->exec("ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS variant VARCHAR(100) NULL AFTER engine_code");
    $pdo->exec("ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS transmission VARCHAR(20) NULL AFTER variant");
    $pdo->exec("ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS hvac_type VARCHAR(30) NULL AFTER transmission");
});

$resolveVehicleTechnicalProfile = static function(array $data): array {
    foreach (['engineType', 'engineCode', 'variant', 'transmission', 'hvacType'] as $field) {
        $value = $data[$field] ?? null;
        if ($value !== null && !is_string($value)) {
            throw new InvalidArgumentException('Atribut teknis kendaraan harus berupa teks atau null.');
        }
    }
    $engineType = trim((string)($data['engineType'] ?? '')) ?: null;
    $engineCode = strtoupper(trim((string)($data['engineCode'] ?? ''))) ?: null;
    $variant = strtoupper(trim((string)($data['variant'] ?? ''))) ?: null;
    $transmission = strtoupper(trim((string)($data['transmission'] ?? ''))) ?: null;
    $hvacType = trim((string)($data['hvacType'] ?? '')) ?: null;
    if ($engineType !== null && !in_array($engineType, ['Bensin','Diesel','Hybrid','Listrik'], true)) throw new InvalidArgumentException('Jenis mesin kendaraan tidak valid.');
    if ($transmission !== null && !in_array($transmission, ['MT','AT','CVT','DCT'], true)) throw new InvalidArgumentException('Transmisi kendaraan tidak valid.');
    if ($hvacType !== null && !in_array($hvacType, ['Manual','Digital','Dual Zone'], true)) throw new InvalidArgumentException('Sistem AC kendaraan tidak valid.');
    if ($engineCode !== null && strlen($engineCode) > 50) throw new InvalidArgumentException('Kode mesin kendaraan terlalu panjang.');
    if ($variant !== null && strlen($variant) > 100) throw new InvalidArgumentException('Varian kendaraan terlalu panjang.');
    return compact('engineType', 'engineCode', 'variant', 'transmission', 'hvacType');
};

$resolveVehicleCatalog = static function (PDO $pdo, array $data): array {
    $brandInput = trim((string)($data['brand'] ?? ''));
    $modelInput = trim((string)($data['model'] ?? ''));
    if ($brandInput === '' || $modelInput === '') {
        throw new InvalidArgumentException('Merek dan tipe/model wajib dipilih.');
    }
    $brandStmt = $pdo->prepare("SELECT id,name,is_active FROM vehicle_brands WHERE id=? OR LOWER(TRIM(name))=LOWER(TRIM(?)) ORDER BY id=? DESC LIMIT 1");
    $brandStmt->execute([(string)($data['brandId'] ?? ''), $brandInput, (string)($data['brandId'] ?? '')]);
    $brand = $brandStmt->fetch();
    if (!$brand || !(bool)$brand['is_active']) throw new InvalidArgumentException('Merek tidak tersedia pada Master Kendaraan. Tambahkan atau aktifkan merek terlebih dahulu.');

    $modelStmt = $pdo->prepare("SELECT id,name,is_active FROM vehicle_models WHERE brand_id=? AND (id=? OR LOWER(TRIM(name))=LOWER(TRIM(?))) ORDER BY id=? DESC LIMIT 1");
    $modelStmt->execute([$brand['id'], (string)($data['modelId'] ?? ''), $modelInput, (string)($data['modelId'] ?? '')]);
    $model = $modelStmt->fetch();
    if (!$model || !(bool)$model['is_active']) throw new InvalidArgumentException('Tipe/model tidak tersedia untuk merek yang dipilih. Tambahkan atau aktifkan tipe terlebih dahulu.');
    $generation = null;
    // CC boleh dicatat walau generasi belum diketahui.
    $engineCc=(int)($data['engineCc']??0) ?: null;
    if ($engineCc && ($engineCc < 600 || $engineCc > 10000)) throw new InvalidArgumentException('Kapasitas mesin tidak valid.');
    if (!empty($data['generationId']) || trim((string)($data['generationName'] ?? '')) !== '') {
        $generationStmt=$pdo->prepare("SELECT id,name,year_from,year_to,is_active FROM vehicle_generations WHERE model_id=? AND (id=? OR LOWER(TRIM(name))=LOWER(TRIM(?))) LIMIT 1");
        $generationStmt->execute([$model['id'],(string)($data['generationId']??''),trim((string)($data['generationName']??''))]);
        $generation=$generationStmt->fetch();
        if (!$generation || !(bool)$generation['is_active']) throw new InvalidArgumentException('Generasi tidak tersedia untuk tipe yang dipilih.');
        if ($engineCc) {
            // Hanya generasi yang punya daftar CC yang membatasi pilihan.
            $engineStmt=$pdo->prepare("SELECT COUNT(*)=0 OR COALESCE(SUM(engine_cc=?),0)>0 FROM vehicle_generation_engines WHERE generation_id=?");
            $engineStmt->execute([$engineCc,$generation['id']]);
            if (!(int)$engineStmt->fetchColumn()) throw new InvalidArgumentException('Kapasitas mesin tidak tersedia untuk generasi yang dipilih. Pilih Belum Diketahui atau perbaiki master.');
        }
        $year=(int)($data['year']??0);
        if ($year && ((!empty($generation['year_from']) && $year<(int)$generation['year_from']) || (!empty($generation['year_to']) && $year>(int)$generation['year_to']))) throw new InvalidArgumentException('Tahun kendaraan berada di luar rentang generasi yang dipilih.');
    }
    return [$brand, $model, $generation, $engineCc];
};

$resolveVehicleColor = static function (PDO $pdo, array $data): array {
    $colorInput = trim((string)($data['color'] ?? ''));
    if ($colorInput === '' || strtolower($colorInput) === 'lainnya') {
        throw new InvalidArgumentException('Warna kendaraan wajib dipilih secara jelas. Warna "Lainnya" tidak diperbolehkan.');
    }
    $stmt = $pdo->prepare("SELECT id,name,is_active FROM vehicle_colors WHERE LOWER(TRIM(name))=LOWER(TRIM(?)) LIMIT 1");
    $stmt->execute([$colorInput]);
    $color = $stmt->fetch();
    if (!$color || !(bool)$color['is_active']) {
        throw new InvalidArgumentException('Warna tidak tersedia pada Master Kendaraan. Tambahkan warna yang sebenarnya terlebih dahulu.');
    }
    return $color;
};

switch ($method) {
    case 'GET':
        $rows = $pdo->query(CUSTOMER_VEHICLE_SELECT . " ORDER BY v.plate_number")->fetchAll();
        foreach ($rows as &$r) {
            $r['plateNumber']        = $r['plate_number'];
            $r['brandId']            = $r['brand_id'] ?? null;
            $r['modelId']            = $r['model_id'] ?? null;
            $r['generationId']       = $r['generation_id'] ?? null;
            $r['generationName']     = $r['generation_name'] ?? '';
            $r['engineCc']           = isset($r['engine_cc']) ? (int)$r['engine_cc'] : null;
            $r['engineType']         = $r['engine_type'] ?? null;
            $r['engineCode']         = $r['engine_code'] ?? null;
            $r['variant']            = $r['variant'] ?? null;
            $r['transmission']       = $r['transmission'] ?? null;
            $r['hvacType']           = $r['hvac_type'] ?? null;
            $r['registrationDate']   = $r['registration_date'];
            $r['createdAt']          = $r['created_at'] ?? null;
            $r['updatedAt']          = $r['updated_at'] ?? null;
            $r['branchId']           = $r['branch_id'];
            $r['firstSeenBranchId']  = $r['first_seen_branch_id'] ?? $r['branch_id'];
        }
        respondSuccess($rows);
        break;

    case 'POST':
        $d = getInput();
        $plate = normalizeVehiclePlate((string)($d['plateNumber'] ?? ''));
        if ($plate === '') respondError('Nomor plat wajib diisi.', 422);
        if (empty($d['brand']) || empty($d['model']) || empty($d['color'])) {
            respondError('Merek, model, dan warna wajib diisi.', 422);
        }
        try { [$brand, $model, $generation, $engineCc] = $resolveVehicleCatalog($pdo, $d); $technical = $resolveVehicleTechnicalProfile($d); $color = $resolveVehicleColor($pdo, $d); }
        catch (InvalidArgumentException $e) { respondError($e->getMessage(), 422); }
        $customerStmt = $pdo->prepare("SELECT id, customer_code, COALESCE(NULLIF(TRIM(company_name),''),name) AS name, phone, address FROM customers WHERE id = ?");
        $customerStmt->execute([(string)($d['customerRefId'] ?? '')]);
        $customer = $customerStmt->fetch();
        if (!$customer) respondError('Pelanggan kendaraan tidak ditemukan.', 422);
        $duplicate = findVehicleByNormalizedPlate($pdo, $plate);
        if ($duplicate) respondError('Plat sudah terdaftar atas nama ' . $duplicate['customer_name'] . '.', 409);
        $branchId = (string)($d['branchId'] ?? '');
        requireAccessibleBranch($pdo, $requestUser ?? requireAuthenticatedUser($pdo), $branchId);
        $firstSeenBranchId = (string)($d['firstSeenBranchId'] ?? $branchId);
        requireAccessibleBranch($pdo, $requestUser ?? requireAuthenticatedUser($pdo), $firstSeenBranchId);

        $vehicleId = $d['id'] ?? generateId();
        $stmt = $pdo->prepare("INSERT INTO vehicles (id, plate_number, brand, model, brand_id, model_id, generation_id, generation_name, engine_cc, engine_type, engine_code, variant, transmission, hvac_type, year, color, customer_id, customer_name, customer_code, phone, address, registration_date, notes, branch_id, first_seen_branch_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        $stmt->execute([
            $vehicleId,
            $plate, $brand['name'], $model['name'], $brand['id'], $model['id'],
            $generation['id']??null,$generation['name']??'',$engineCc,
            $technical['engineType'],$technical['engineCode'],$technical['variant'],$technical['transmission'],$technical['hvacType'],
            $d['year'] ?? 0, $color['name'],
            $customer['id'], $customer['name'],
            $customer['customer_code'], $customer['phone'] ?? '', $customer['address'] ?? '',
            $d['registrationDate'] ?? nowDate(),
            $d['notes'] ?? '',
            $branchId, $firstSeenBranchId
        ]);
        $ownerStmt=$pdo->prepare("SELECT primary_contact_id FROM customers WHERE id=?");$ownerStmt->execute([$customer['id']]);$ownerId=(string)($ownerStmt->fetchColumn()?:'');
        if($ownerId!=='')$pdo->prepare("INSERT IGNORE INTO vehicle_people(vehicle_id,person_id,assignment_role,is_primary) VALUES(?,?,'Owner',1)")->execute([$vehicleId,$ownerId]);
        respondSuccess(null, 'Kendaraan ditambahkan');
        break;

    case 'PUT':
        if (!$id) respondError('ID required');
        $d = getInput();
        $currentStmt = $pdo->prepare("SELECT * FROM vehicles WHERE id=?");
        $currentStmt->execute([$id]);
        $current = $currentStmt->fetch();
        if (!$current) respondError('Kendaraan tidak ditemukan', 404);
        // Kendaraan adalah master global; cabang pertama tetap menjadi asal data.
        $branchId = (string)$current['branch_id'];
        $plate = normalizeVehiclePlate((string)($d['plateNumber'] ?? ''));
        if ($plate === '') respondError('Nomor plat wajib diisi.', 422);
        if (empty($d['brand']) || empty($d['model']) || empty($d['color'])) {
            respondError('Merek, model, dan warna wajib diisi.', 422);
        }
        try { [$brand, $model, $generation, $engineCc] = $resolveVehicleCatalog($pdo, $d); $technical = $resolveVehicleTechnicalProfile($d); $color = $resolveVehicleColor($pdo, $d); }
        catch (InvalidArgumentException $e) { respondError($e->getMessage(), 422); }
        $customerStmt = $pdo->prepare("SELECT id, customer_code, COALESCE(NULLIF(TRIM(company_name),''),name) AS name, phone, address FROM customers WHERE id = ?");
        $customerStmt->execute([(string)($d['customerRefId'] ?? '')]);
        $customer = $customerStmt->fetch();
        if (!$customer) respondError('Pelanggan kendaraan tidak ditemukan.', 422);
        $duplicate = findVehicleByNormalizedPlate($pdo, $plate, (string)$id);
        if ($duplicate) respondError('Plat sudah terdaftar atas nama ' . $duplicate['customer_name'] . '.', 409);
        $stmt = $pdo->prepare("UPDATE vehicles SET plate_number=?, brand=?, model=?, brand_id=?, model_id=?, generation_id=?, generation_name=?, engine_cc=?, engine_type=?, engine_code=?, variant=?, transmission=?, hvac_type=?, year=?, color=?, customer_id=?, customer_name=?, customer_code=?, phone=?, address=?, notes=?, branch_id=? WHERE id=?");
        $stmt->execute([
            $plate, $brand['name'], $model['name'], $brand['id'], $model['id'],
            $generation['id']??null,$generation['name']??'',$engineCc,
            $technical['engineType'],$technical['engineCode'],$technical['variant'],$technical['transmission'],$technical['hvacType'],
            $d['year'] ?? 0, $color['name'],
            $customer['id'], $customer['name'],
            $customer['customer_code'], $customer['phone'] ?? '', $customer['address'] ?? '',
            $d['notes'] ?? '', $branchId, $id
        ]);
        if ((string)($current['customer_id'] ?? '') !== (string)$customer['id']) {
            $pdo->prepare("DELETE vp FROM vehicle_people vp JOIN customer_people cp ON cp.id=vp.person_id WHERE vp.vehicle_id=? AND cp.customer_id<>?")->execute([$id,$customer['id']]);
        }
        $pdo->prepare("INSERT INTO customer_master_audit_logs(entity_type,entity_id,action_type,before_json,after_json,user_id,user_name) VALUES('vehicle',?,'update',?,?,?,?)")
            ->execute([$id,json_encode($current,JSON_UNESCAPED_UNICODE),json_encode(['plateNumber'=>$plate,'brand'=>$brand['name'],'model'=>$model['name'],'year'=>(int)($d['year']??0),'color'=>$color['name'],'customerId'=>$customer['id'],'notes'=>$d['notes']??''],JSON_UNESCAPED_UNICODE),$requestUser['id']??null,$requestUser['name']??null]);
        respondSuccess(null, 'Kendaraan diupdate');
        break;

    case 'DELETE':
        if (!$id) respondError('ID required');
        $check=$pdo->prepare("SELECT COUNT(*) FROM work_orders WHERE vehicle_ref_id=?");$check->execute([$id]);
        if((int)$check->fetchColumn()>0) respondError('Kendaraan sudah memiliki histori WO dan tidak dapat dihapus.',409);
        $pdo->prepare("DELETE FROM vehicle_people WHERE vehicle_id=?")->execute([$id]);
        $pdo->prepare("DELETE FROM vehicles WHERE id=?")->execute([$id]);
        respondSuccess(null, 'Kendaraan dihapus');
        break;

    default: respondError('Method not allowed', 405);
}
