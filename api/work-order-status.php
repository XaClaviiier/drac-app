<?php
/**
 * Satu pintu perubahan status WO dari luar endpoint work-orders (pembayaran,
 * hapus faktur, impor historis): selalu menulis status_log dan updated_at.
 * Aturan transisi untuk pengguna tetap di PUT work-orders.php; fungsi ini
 * hanya untuk sinkronisasi sistem yang memang memaksa status tertentu.
 */

const WORK_ORDER_STATUSES = ['Register', 'Proses', 'Selesai', 'Closed'];

function appendWorkOrderStatusLog(array $logs, string $from, string $to, array $actor, string $reason, DateTimeImmutable $now): array {
    $logs[] = [
        'from' => $from,
        'to' => $to,
        'at' => $now->format(DateTimeInterface::ATOM),
        'byUserId' => $actor['id'] ?? '-',
        'byUserName' => $actor['name'] ?? $actor['username'] ?? 'System',
        'reason' => $reason,
    ];
    return $logs;
}

/** Mengembalikan true bila status benar-benar berubah. Panggil di dalam transaksi. */
function transitionWorkOrderStatus(PDO $pdo, string $woId, string $to, array $actor, string $reason, ?DateTimeImmutable $now = null): bool {
    if (!in_array($to, WORK_ORDER_STATUSES, true)) {
        throw new InvalidArgumentException("Status WO tidak dikenal: {$to}");
    }
    $now = $now ?? new DateTimeImmutable('now', new DateTimeZone('Asia/Makassar'));
    $isMysql = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql';

    $select = $pdo->prepare('SELECT status, status_log FROM work_orders WHERE id = ?' . ($isMysql ? ' FOR UPDATE' : ''));
    $select->execute([$woId]);
    $row = $select->fetch();
    if (!$row || (string)$row['status'] === $to) return false;

    $logs = json_decode((string)($row['status_log'] ?? '[]'), true);
    if (!is_array($logs)) $logs = [];
    $logs = appendWorkOrderStatusLog($logs, (string)$row['status'], $to, $actor, $reason, $now);

    $stamp = $isMysql ? 'CURRENT_TIMESTAMP(6)' : 'CURRENT_TIMESTAMP';
    $pdo->prepare("UPDATE work_orders SET status = ?, status_log = ?, updated_at = {$stamp} WHERE id = ?")
        ->execute([$to, json_encode($logs, JSON_UNESCAPED_UNICODE), $woId]);
    return true;
}
