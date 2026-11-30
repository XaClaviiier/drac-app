<?php
require_once __DIR__ . '/../customer-import.php';
if (in_array($id, ['import-preview', 'import'], true)) {
    require __DIR__ . '/customer-import.php';
    return;
}
$sanitizeCustomerName = static function ($value): string {
    $name = trim((string)$value);
    $name = preg_replace('/^(?:(?:reg)(?:\s+wo)?|wo)\b\s*[,;:\-]?\s*/iu', '', $name);
    $name = preg_replace('/^[,;:\-\s]+|[,;:\-\s]+$/u', '', (string)$name);
    $name = preg_replace('/\s+/u', ' ', (string)$name);
    $name = trim((string)$name);
    return function_exists('mb_strtoupper') ? mb_strtoupper($name, 'UTF-8') : strtoupper($name);
};
if ($method === 'POST' || $method === 'PUT') {
    $d = getInput();
    $paymentTermDays = $d['paymentTermDays'] ?? null;
    if ($paymentTermDays === '') $paymentTermDays = null;
    if ($paymentTermDays !== null) {
        try {
            $paymentTermDays = parseBoundedDecimalInteger($paymentTermDays, '0', '65535', 'Tempo penagihan');
        } catch (InvalidArgumentException $e) {
            respondError($e->getMessage(), 422);
        }
    }
}
switch ($method) {
    case 'GET':
        $rows = $pdo->query("SELECT * FROM customers ORDER BY customer_code")->fetchAll();
        foreach ($rows as &$r) {
            $r['categories'] = json_decode($r['categories'] ?? '[]', true) ?: [];
            $r['customerCode']       = $r['customer_code'];
            $r['companyName']        = $r['company_name'] ?? '';
            if (trim((string)$r['companyName']) !== '') $r['name'] = $r['companyName'];
            $r['accountType']        = $r['account_type'] ?? 'Pribadi';
            $r['primaryContactId']   = $r['primary_contact_id'] ?? null;
            $r['billingContactId']   = $r['billing_contact_id'] ?? null;
            $r['paymentTermDays']    = isset($r['payment_term_days']) ? (int)$r['payment_term_days'] : null;
            $r['branchId']           = $r['branch_id'];
            $r['firstSeenBranchId']  = $r['first_seen_branch_id'] ?? $r['branch_id'];
            $r['createdAt']          = $r['created_at'];
        }
        respondSuccess($rows);
        break;

    case 'POST':
        $companyName = trim((string)($d['companyName'] ?? ''));
        $name = $sanitizeCustomerName($d['name'] ?? '');
        if ($name === '' && $companyName !== '') $name = function_exists('mb_strtoupper') ? mb_strtoupper($companyName, 'UTF-8') : strtoupper($companyName);
        $phone = trim((string)($d['phone'] ?? ''));
        if ($name === '') respondError('Nama pelanggan wajib diisi.', 422);
        $branchId = (string)($d['branchId'] ?? '');
        requireAccessibleBranch($pdo, $requestUser ?? requireAuthenticatedUser($pdo), $branchId);
        $firstSeenBranchId = (string)($d['firstSeenBranchId'] ?? $branchId);
        requireAccessibleBranch($pdo, $requestUser ?? requireAuthenticatedUser($pdo), $firstSeenBranchId);
        if ((int)$pdo->query("SELECT GET_LOCK('customer_code_sequence', 10)")->fetchColumn() !== 1) respondError('Master pelanggan sedang diproses. Coba lagi.', 409);
        $normalizedPhone = customerImportPhone($phone) ?: preg_replace('/\D/', '', $phone);
        foreach ($pdo->query("SELECT customer_code, name, phone FROM customers")->fetchAll() as $existing) {
            if ($normalizedPhone !== '' && (customerImportPhone((string)$existing['phone']) ?: preg_replace('/\D/', '', (string)$existing['phone'])) === $normalizedPhone) {
                $pdo->query("SELECT RELEASE_LOCK('customer_code_sequence')");
                respondError('Nomor HP sudah terdaftar atas nama ' . $existing['name'] . ' (' . $existing['customer_code'] . ').', 409);
            }
        }
        $maxRow = $pdo->query("
            SELECT MAX(CAST(SUBSTRING(customer_code, 5) AS UNSIGNED))
            FROM customers WHERE customer_code REGEXP '^PLG-[0-9]+$'
        ")->fetchColumn();
        $code = 'PLG-' . str_pad((string)(((int)$maxRow) + 1), 3, '0', STR_PAD_LEFT);

        $customerId = $d['id'] ?? generateId();
        $accountType = $companyName !== '' ? 'Perusahaan' : 'Pribadi';
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare("INSERT INTO customers (id, customer_code, name, company_name, account_type, phone, email, address, branch_id, first_seen_branch_id, payment_term_days) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
            $stmt->execute([$customerId,$code,$name,$companyName,$accountType,$phone,$d['email'] ?? '',$d['address'] ?? '',$branchId,$firstSeenBranchId,$paymentTermDays]);
            // Older forms explicitly sent a different PIC name alongside the company.
            if ($companyName !== '' && $name !== $sanitizeCustomerName($companyName)) {
                $personId = generateId();
                $pdo->prepare("INSERT INTO customer_people(id,customer_id,name,phone,email,relationship_label,is_active) VALUES(?,?,?,?,?,'Pemilik akun',1)")
                    ->execute([$personId,$customerId,$name,$phone,$d['email'] ?? '']);
                $role = $pdo->prepare("INSERT INTO customer_person_roles(person_id,role_code) VALUES(?,?)");
                foreach (['Owner','PIC','Keuangan'] as $codeRole) $role->execute([$personId,$codeRole]);
                $pdo->prepare('UPDATE customers SET primary_contact_id=?,billing_contact_id=? WHERE id=?')->execute([$personId,$personId,$customerId]);
            }
            $pdo->prepare("INSERT INTO customer_master_audit_logs(entity_type,entity_id,action_type,after_json,user_id,user_name) VALUES('customer',?,'create',?,?,?)")->execute([$customerId,json_encode(['name'=>$name,'companyName'=>$companyName,'accountType'=>$accountType,'phone'=>$phone,'email'=>$d['email']??'','address'=>$d['address']??'','paymentTermDays'=>$paymentTermDays],JSON_UNESCAPED_UNICODE),$requestUser['id']??null,$requestUser['name']??null]);
            $pdo->commit();
        } catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); throw $e; }
        finally { $pdo->query("SELECT RELEASE_LOCK('customer_code_sequence')"); }
        respondSuccess(['customerCode' => $code], 'Pelanggan ditambahkan');
        break;

    case 'PUT':
        if (!$id) respondError('ID required');
        $name = $sanitizeCustomerName($d['name'] ?? '');
        if ($name === '') respondError('Nama pelanggan wajib diisi.', 422);
        if ((int)$pdo->query("SELECT GET_LOCK('customer_code_sequence', 10)")->fetchColumn() !== 1) respondError('Master pelanggan sedang diproses. Coba lagi.', 409);
        try {
            $pdo->beginTransaction();
            $stmt = $pdo->prepare('SELECT * FROM customers WHERE id=? FOR UPDATE');
            $stmt->execute([$id]);
            $current = $stmt->fetch();
            if (!$current) throw new DomainException('Pelanggan tidak ditemukan.', 404);
            $code = trim((string)($d['customerCode'] ?? $current['customer_code']));
            if (!preg_match('/^.{1,20}$/uD', $code)) throw new DomainException('ID pelanggan wajib diisi, maksimal 20 karakter.', 422);
            if (isset($d['expectedCustomerCode']) && $d['expectedCustomerCode'] !== $current['customer_code']) {
                throw new DomainException('ID pelanggan telah berubah. Muat ulang data pelanggan.', 409);
            }
            $duplicate = $pdo->prepare('SELECT 1 FROM customers WHERE customer_code=? AND id<>?');
            $duplicate->execute([$code,$id]);
            if ($duplicate->fetchColumn()) throw new DomainException('ID pelanggan sudah digunakan pelanggan lain.', 409);
            $newPhone = customerImportPhone((string)($d['phone'] ?? ''));
            foreach ($pdo->query('SELECT id,phone FROM customers')->fetchAll() as $other) {
                if ($other['id'] !== $id && $newPhone !== '' && customerImportPhone((string)$other['phone']) === $newPhone) {
                    throw new DomainException('Nomor HP sudah digunakan pelanggan lain.', 409);
                }
            }
            $companyName = trim((string)($d['companyName'] ?? $current['company_name'] ?? ''));
            $accountType = $companyName !== '' ? 'Perusahaan' : 'Pribadi';
            $after = ['customerCode'=>$code,'name'=>$name,'companyName'=>$companyName,'accountType'=>$accountType,'phone'=>$d['phone']??'','email'=>$d['email']??'','address'=>$d['address']??'','branchId'=>$current['branch_id']];
            $after['paymentTermDays'] = array_key_exists('paymentTermDays', $d) ? $paymentTermDays : $current['payment_term_days'];
            $stmt = $pdo->prepare("UPDATE customers SET customer_code=?,name=?,company_name=?,account_type=?,phone=?,email=?,address=?,payment_term_days=? WHERE id=?");
            $stmt->execute([$code,$name,$companyName,$accountType,$after['phone'],$after['email'],$after['address'],$after['paymentTermDays'],$id]);
            $pdo->prepare("INSERT INTO customer_master_audit_logs(entity_type,entity_id,action_type,before_json,after_json,user_id,user_name) VALUES('customer',?,'update',?,?,?,?)")->execute([$id,json_encode($current,JSON_UNESCAPED_UNICODE),json_encode($after,JSON_UNESCAPED_UNICODE),$requestUser['id']??null,$requestUser['name']??null]);
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            if (!$e instanceof DomainException) throw $e;
            $validationError = $e;
        } finally {
            $pdo->query("SELECT RELEASE_LOCK('customer_code_sequence')");
        }
        if (isset($validationError)) respondError($validationError->getMessage(), $validationError->getCode());
        respondSuccess(null, 'Pelanggan diupdate');
        break;

    case 'DELETE':
        if (!$id) respondError('ID required');
        foreach ([['vehicles','customer_id'],['work_orders','customer_ref_id'],['sales_invoices','customer_ref_id']] as [$table,$column]) {
            $check=$pdo->prepare("SELECT COUNT(*) FROM {$table} WHERE {$column}=?");$check->execute([$id]);
            if((int)$check->fetchColumn()>0) respondError('Pelanggan sudah memiliki kendaraan atau transaksi. Nonaktifkan/arsipkan data, jangan hapus histori.',409);
        }
        $personIds=$pdo->prepare("SELECT id FROM customer_people WHERE customer_id=?");$personIds->execute([$id]);$personIds=$personIds->fetchAll(PDO::FETCH_COLUMN);
        foreach($personIds as $personId){$pdo->prepare("DELETE FROM vehicle_people WHERE person_id=?")->execute([$personId]);$pdo->prepare("DELETE FROM customer_person_roles WHERE person_id=?")->execute([$personId]);}
        $pdo->prepare("DELETE FROM customer_people WHERE customer_id=?")->execute([$id]);
        $pdo->prepare("DELETE FROM customers WHERE id=?")->execute([$id]);
        respondSuccess(null, 'Pelanggan dihapus');
        break;

    default: respondError('Method not allowed', 405);
}
