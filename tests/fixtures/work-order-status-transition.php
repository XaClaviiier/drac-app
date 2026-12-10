<?php
// Fixture: SQLite in-memory, tanpa api/config.php dan tanpa kredensial aplikasi.
require __DIR__.'/../../api/work-order-status.php';

$pdo = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$pdo->exec("CREATE TABLE work_orders (id TEXT PRIMARY KEY, status TEXT NOT NULL, status_log TEXT NULL, updated_at TEXT NULL)");
$pdo->exec("INSERT INTO work_orders(id,status,status_log) VALUES
  ('WO-A','Proses','[{\"from\":\"Register\",\"to\":\"Proses\",\"at\":\"2026-12-01T08:00:00+08:00\",\"byUserId\":\"U1\",\"byUserName\":\"Teknisi\"}]'),
  ('WO-B','Selesai',NULL),
  ('WO-C','Proses','bukan-json')");

$actor = ['id' => 'U9', 'name' => 'Kasir'];
$now = new DateTimeImmutable('2026-12-10T09:30:00+08:00');
$row = static fn(string $id) => $pdo->query("SELECT status,status_log,updated_at FROM work_orders WHERE id='$id'")->fetch();
$result = [];

// Perubahan status: tercatat di status_log dan updated_at.
$result['changed'] = transitionWorkOrderStatus($pdo, 'WO-A', 'Selesai', $actor, '[SYSTEM_SYNC] Pembayaran faktur INV-1', $now);
$a = $row('WO-A');
$log = json_decode($a['status_log'], true);
$result['aStatus'] = $a['status'];
$result['aLogCount'] = count($log);
$result['aKeptOld'] = $log[0]['byUserName'] ?? null;
$result['aEntry'] = $log[1] ?? null;
$result['aUpdatedAt'] = $a['updated_at'] !== null && $a['updated_at'] !== '';

// Status sama: tidak ada perubahan dan tidak ada entri log.
$result['sameStatus'] = transitionWorkOrderStatus($pdo, 'WO-B', 'Selesai', $actor, 'tidak perlu', $now);
$result['sameLogStillNull'] = $row('WO-B')['status_log'] === null;

// WO tidak ada.
$result['missing'] = transitionWorkOrderStatus($pdo, 'WO-X', 'Selesai', $actor, 'x', $now);

// Log rusak diperlakukan sebagai kosong, bukan membuat error.
$result['brokenLogChanged'] = transitionWorkOrderStatus($pdo, 'WO-C', 'Selesai', $actor, 'perbaikan', $now);
$result['brokenLogCount'] = count(json_decode($row('WO-C')['status_log'], true));

// Status tujuan tidak dikenal ditolak.
$result['invalidRejected'] = (function () use ($pdo, $actor, $now) {
    try { transitionWorkOrderStatus($pdo, 'WO-A', 'Dibayar', $actor, 'x', $now); return false; }
    catch (InvalidArgumentException $error) { return true; }
})();

// Fungsi murni.
$pure = appendWorkOrderStatusLog([], 'Register', 'Closed', [], 'alasan', $now);
$result['pureActorDefault'] = [$pure[0]['byUserId'], $pure[0]['byUserName']];

echo json_encode($result);
