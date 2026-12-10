<?php
/** Close Register/Diagnosa WOs after the workshop day with an auditable reason. */
function autoCloseExpiredDiagnoses(PDO $pdo, ?DateTimeImmutable $now = null): int {
    $zone = new DateTimeZone('Asia/Makassar');
    $now = $now ? $now->setTimezone($zone) : new DateTimeImmutable('now', $zone);
    $today = $now->format('Y-m-d');
    $cutoff = $now->format('H:i:s');
    $expiredBefore = $cutoff >= '17:30:00' ? $today : $now->modify('-1 day')->format('Y-m-d');
    $reason = 'Diagnosa tidak dikerjakan sampai akhir hari.';
    $actorName = 'System · Auto Lost Sales';
    $pdo->beginTransaction();
    try {
        // WO yang baru dibuat hari ini boleh memakai tanggal transaksi mundur.
        // Jangan langsung mengubahnya menjadi Lost Sales hanya karena tanggal
        // dokumennya historis; tunggu sampai WO tersebut melewati hari inputnya.
        $stmt = $pdo->prepare("SELECT id,status,date,status_log FROM work_orders
            WHERE status='Register' AND (invoice_id IS NULL OR invoice_id='')
              AND (invoice_number IS NULL OR invoice_number='')
              AND (continued_to_wo_id IS NULL OR continued_to_wo_id='')
              AND date<=? AND (date<? OR (COALESCE(transaction_time,'00:00:00') <= '17:30:00' AND (created_at IS NULL OR created_at<=?)))
              AND (date=? OR created_at IS NULL OR created_at<?)
            FOR UPDATE");
        $stmt->execute([$expiredBefore, $expiredBefore, $expiredBefore.' 17:30:00', $today, $today]);
        $update = $pdo->prepare("UPDATE work_orders SET status='Closed',cancel_reason=?,status_log=?,updated_at=CURRENT_TIMESTAMP(6) WHERE id=? AND status='Register'");
        $count = 0;
        foreach ($stmt->fetchAll() as $row) {
            $logs = json_decode((string)($row['status_log'] ?? '[]'), true);
            if (!is_array($logs)) $logs = [];
            $logs[] = [
                'from' => 'Register', 'to' => 'Closed', 'at' => $now->format(DateTimeInterface::ATOM),
                'byUserId' => 'SYSTEM_AUTO_LOST_SALES', 'byUserName' => $actorName,
                'reason' => '[AUTO_LOST_SALES_END_OF_DAY] '.$reason,
            ];
            $update->execute([$reason, json_encode($logs, JSON_UNESCAPED_UNICODE), $row['id']]);
            $count += $update->rowCount();
        }
        $pdo->commit();
        return $count;
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

/**
 * True bila sudah lewat $interval detik sejak penutupan terakhir. Stempel waktu
 * disimpan sebagai mtime file; bila file tidak bisa ditulis, tetap jalan
 * (perilaku lama) supaya Lost Sales otomatis tidak pernah berhenti.
 */
function autoCloseDue(string $stampFile, ?int $now = null, int $interval = 300): bool {
    $now = $now ?? time();
    // PHP < 8.3.19 tidak membersihkan cache stat setelah touch() (bug #72666),
    // jadi mtime dibaca segar dan cache dibersihkan lagi setelah stempel ditulis.
    clearstatcache(true, $stampFile);
    $last = is_file($stampFile) ? (int)@filemtime($stampFile) : 0;
    if ($last > 0 && ($now - $last) < $interval) return false;
    @touch($stampFile, $now);
    clearstatcache(true, $stampFile);
    return true;
}

/** Dipakai request baca (GET) agar tidak mengunci dan menulis WO di setiap muat data. */
function autoCloseExpiredDiagnosesIfDue(PDO $pdo, ?string $stampFile = null): int {
    $stampFile = $stampFile ?? sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'drac-auto-close-' . substr(md5(__DIR__), 0, 12) . '.stamp';
    return autoCloseDue($stampFile) ? autoCloseExpiredDiagnoses($pdo) : 0;
}
