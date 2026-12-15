<?php
// ==========================================================
// Absen mandiri (Hadir / Selesai) dan tugas harian tim.
// Absen memakai tabel technician_attendance yang juga dibaca hitungan bonus.
// ==========================================================

function ensureTeamBoardSchema(PDO $pdo): void {
    $pdo->exec("CREATE TABLE IF NOT EXISTS team_tasks (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        title VARCHAR(120) NOT NULL,
        scope VARCHAR(10) NOT NULL DEFAULT 'branch',
        branch_id VARCHAR(20) NULL,
        weekdays VARCHAR(20) NOT NULL DEFAULT '1,2,3,4,5,6,7',
        assignee_ids TEXT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_by VARCHAR(64) NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    // owner_key kosong = tugas cabang (satu centang per cabang); user_id = tugas orang.
    $pdo->exec("CREATE TABLE IF NOT EXISTS team_task_checks (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        task_id VARCHAR(64) NOT NULL,
        check_date DATE NOT NULL,
        branch_id VARCHAR(20) NOT NULL,
        owner_key VARCHAR(64) NOT NULL DEFAULT '',
        user_id VARCHAR(64) NOT NULL,
        user_name VARCHAR(150) NOT NULL,
        checked_at DATETIME NOT NULL,
        UNIQUE KEY uq_team_task_check (task_id,check_date,branch_id,owner_key),
        KEY idx_team_task_check_day (check_date,branch_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->exec("CREATE TABLE IF NOT EXISTS branch_locations (
        branch_id VARCHAR(20) NOT NULL PRIMARY KEY,
        latitude DECIMAL(10,7) NOT NULL,
        longitude DECIMAL(10,7) NOT NULL,
        radius_m INT NOT NULL DEFAULT 150,
        updated_by VARCHAR(64) NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
}

function teamDistanceMeters(float $lat1, float $lng1, float $lat2, float $lng2): float {
    $dLat = deg2rad($lat2 - $lat1);
    $dLng = deg2rad($lng2 - $lng1);
    $a = sin($dLat / 2) ** 2 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLng / 2) ** 2;
    return 6371000 * 2 * asin(min(1.0, sqrt($a)));
}

function teamCoordinates(array $input): array {
    $lat = $input['latitude'] ?? null;
    $lng = $input['longitude'] ?? null;
    if (!is_numeric($lat) || !is_numeric($lng) || abs((float)$lat) > 90 || abs((float)$lng) > 180) {
        throw new InvalidArgumentException('Lokasi HP belum terbaca. Izinkan akses lokasi lalu coba lagi.');
    }
    return [(float)$lat, (float)$lng];
}

function teamMembers(PDO $pdo, string $branchId): array {
    $stmt = $pdo->prepare("SELECT u.id,u.name,COALESCE(r.code,'') role_code,COALESCE(r.name,'') role_name
        FROM users u LEFT JOIN roles r ON r.id=u.role_id
        WHERE u.is_active=1 AND COALESCE(u.is_owner,0)=0
          AND (u.branch_id=? OR EXISTS(SELECT 1 FROM user_branch_access a WHERE a.user_id=u.id AND a.branch_id=?))
        ORDER BY u.name");
    $stmt->execute([$branchId, $branchId]);
    return array_map(static fn(array $row): array => [
        'id' => (string)$row['id'],
        'name' => $row['name'],
        'isTechnician' => strtoupper(trim($row['role_code'])) === 'TKN' || (bool)preg_match('/teknisi|technician/i', $row['role_name']),
    ], $stmt->fetchAll(PDO::FETCH_ASSOC));
}

function teamTaskRow(array $row): array {
    return [
        'id' => $row['id'],
        'title' => $row['title'],
        'scope' => $row['scope'],
        'branchId' => $row['branch_id'],
        'weekdays' => array_values(array_map('intval', array_filter(explode(',', $row['weekdays'])))),
        'assigneeIds' => $row['assignee_ids'] === null ? null : json_decode($row['assignee_ids'], true),
        'isActive' => (bool)$row['is_active'],
    ];
}

function teamBoardPayload(PDO $pdo, array $user, bool $canManage, string $requestedBranch): array {
    $accessible = getAccessibleBranchIds($pdo, $user);
    $branchIds = $requestedBranch === 'ALL' || $requestedBranch === '' ? $accessible : [$requestedBranch];
    if (array_diff($branchIds, $accessible)) throw new DomainException('Akun tidak memiliki akses ke cabang tersebut', 403);

    $today = date('Y-m-d');
    $weekday = (int)date('N');
    $tasks = array_map('teamTaskRow', $pdo->query('SELECT * FROM team_tasks ORDER BY sort_order,created_at,id')->fetchAll(PDO::FETCH_ASSOC));
    $branches = [];
    foreach ($branchIds as $branchId) {
        $name = $pdo->prepare('SELECT name FROM branches WHERE id=? AND is_active=1');
        $name->execute([$branchId]);
        $branchName = $name->fetchColumn();
        if ($branchName === false) continue;

        $attendance = $pdo->prepare("SELECT user_id userId,user_name userName,status,
            TIME_FORMAT(check_in,'%H:%i') checkIn,TIME_FORMAT(check_out,'%H:%i') checkOut
            FROM technician_attendance WHERE attendance_date=? AND branch_id=? ORDER BY check_in,user_name");
        $attendance->execute([$today, $branchId]);

        $checkStmt = $pdo->prepare("SELECT task_id,user_id,user_name,DATE_FORMAT(checked_at,'%H:%i') time
            FROM team_task_checks WHERE check_date=? AND branch_id=? ORDER BY checked_at");
        $checkStmt->execute([$today, $branchId]);
        $checks = [];
        foreach ($checkStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $checks[$row['task_id']][] = ['userId' => $row['user_id'], 'userName' => $row['user_name'], 'time' => $row['time']];
        }

        $todayTasks = [];
        foreach ($tasks as $task) {
            if (!$task['isActive'] || !in_array($weekday, $task['weekdays'], true)) continue;
            if ($task['branchId'] !== null && $task['branchId'] !== $branchId) continue;
            $todayTasks[] = $task + ['checks' => $checks[$task['id']] ?? []];
        }

        $location = $pdo->prepare('SELECT radius_m FROM branch_locations WHERE branch_id=?');
        $location->execute([$branchId]);
        $radius = $location->fetchColumn();

        $branches[] = [
            'id' => $branchId,
            'name' => $branchName,
            'members' => teamMembers($pdo, $branchId),
            'attendance' => $attendance->fetchAll(PDO::FETCH_ASSOC),
            'tasks' => $todayTasks,
            'radius' => $radius === false ? null : (int)$radius,
        ];
    }

    return [
        'date' => $today,
        'userId' => (string)$user['id'],
        'canManage' => $canManage,
        'branches' => $branches,
        'allTasks' => $canManage ? $tasks : [],
    ];
}

function teamAttendance(PDO $pdo, array $user, array $input, bool $leaving): string {
    $branchId = trim((string)($input['branchId'] ?? ''));
    assertAccessibleBranch($pdo, $user, $branchId);
    if (!empty($user['is_owner'])) throw new InvalidArgumentException('Owner tidak perlu absen.');

    $location = $pdo->prepare('SELECT latitude,longitude,radius_m FROM branch_locations WHERE branch_id=?');
    $location->execute([$branchId]);
    $branch = $location->fetch(PDO::FETCH_ASSOC);
    if ($branch) {
        [$lat, $lng] = teamCoordinates($input);
        $distance = teamDistanceMeters((float)$branch['latitude'], (float)$branch['longitude'], $lat, $lng);
        // Toleransi mengikuti akurasi GPS HP, dibatasi agar tidak bisa dipakai dari jauh.
        $tolerance = min(100.0, max(0.0, (float)($input['accuracy'] ?? 0)));
        if ($distance - $tolerance > (int)$branch['radius_m']) {
            throw new DomainException(sprintf('Anda sekitar %d meter dari cabang. Absen hanya bisa dalam radius %d meter.', (int)round($distance), (int)$branch['radius_m']), 403);
        }
    }

    $today = date('Y-m-d');
    $now = date('H:i:s');
    $rows = $pdo->prepare('SELECT id,branch_id,status,check_in,check_out FROM technician_attendance WHERE attendance_date=? AND user_id=?');
    $rows->execute([$today, $user['id']]);
    $current = null;
    foreach ($rows->fetchAll(PDO::FETCH_ASSOC) as $row) {
        if ($row['branch_id'] === $branchId) $current = $row;
        elseif (!$leaving && $row['check_in'] !== null) throw new DomainException('Hari ini Anda sudah absen di cabang lain.', 409);
    }
    if ($current && $current['status'] !== 'Hadir') {
        throw new DomainException('Hari ini Anda tercatat ' . $current['status'] . '. Minta admin mengoreksi.', 409);
    }

    if ($leaving) {
        if (!$current || $current['check_in'] === null) throw new DomainException('Tekan Hadir dulu sebelum Selesai.', 409);
        $pdo->prepare('UPDATE technician_attendance SET check_out=? WHERE id=? AND check_out IS NULL')->execute([$now, $current['id']]);
        return 'Selesai dicatat';
    }
    if ($current) {
        $pdo->prepare('UPDATE technician_attendance SET check_in=? WHERE id=? AND check_in IS NULL')->execute([$now, $current['id']]);
        return 'Kehadiran dicatat';
    }
    $name = $pdo->prepare('SELECT name FROM users WHERE id=?');
    $name->execute([$user['id']]);
    // Jam pertama yang tersimpan tidak ditimpa bila tombol terkirim dua kali.
    $pdo->prepare("INSERT IGNORE INTO technician_attendance(id,attendance_date,user_id,user_name,branch_id,status,check_in,notes,created_by)
        VALUES(?,?,?,?,?,'Hadir',?,?,?)")
        ->execute([generateId(), $today, $user['id'], (string)$name->fetchColumn(), $branchId, $now, $branch ? null : 'Lokasi cabang belum diatur', $user['id']]);
    return 'Kehadiran dicatat';
}

function teamTaskCheck(PDO $pdo, array $user, bool $canManage, array $input): string {
    $branchId = trim((string)($input['branchId'] ?? ''));
    assertAccessibleBranch($pdo, $user, $branchId);
    $stmt = $pdo->prepare('SELECT * FROM team_tasks WHERE id=? AND is_active=1');
    $stmt->execute([(string)($input['taskId'] ?? '')]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    $task = $row ? teamTaskRow($row) : null;
    if (!$task || !in_array((int)date('N'), $task['weekdays'], true) || ($task['branchId'] !== null && $task['branchId'] !== $branchId)) {
        throw new InvalidArgumentException('Tugas ini tidak berlaku hari ini.');
    }

    $userId = (string)$user['id'];
    $ownerKey = '';
    if ($task['scope'] === 'user') {
        $member = null;
        foreach (teamMembers($pdo, $branchId) as $candidate) if ($candidate['id'] === $userId) $member = $candidate;
        $assigned = $member && ($task['assigneeIds'] === null ? $member['isTechnician'] : in_array($userId, $task['assigneeIds'], true));
        if (!$assigned) throw new DomainException('Tugas ini bukan untuk Anda.', 403);
        $ownerKey = $userId;
    }

    $where = [$task['id'], date('Y-m-d'), $branchId, $ownerKey];
    if (empty($input['done'])) {
        $sql = 'DELETE FROM team_task_checks WHERE task_id=? AND check_date=? AND branch_id=? AND owner_key=?';
        if (!$canManage) { $sql .= ' AND user_id=?'; $where[] = $userId; }
        $delete = $pdo->prepare($sql);
        $delete->execute($where);
        if (!$delete->rowCount()) throw new DomainException('Centang hanya bisa dibatalkan oleh yang mengerjakan atau admin.', 403);
        return 'Centang dibatalkan';
    }

    $name = $pdo->prepare('SELECT name FROM users WHERE id=?');
    $name->execute([$userId]);
    $pdo->prepare('INSERT IGNORE INTO team_task_checks(id,task_id,check_date,branch_id,owner_key,user_id,user_name,checked_at) VALUES(?,?,?,?,?,?,?,?)')
        ->execute([generateId(), ...$where, $userId, (string)$name->fetchColumn(), date('Y-m-d H:i:s')]);
    return 'Tugas selesai';
}

function teamTaskSave(PDO $pdo, array $user, array $input): string {
    $title = trim((string)($input['title'] ?? ''));
    if ($title === '' || mb_strlen($title) > 120) throw new InvalidArgumentException('Nama tugas wajib diisi, maksimal 120 huruf.');
    $scope = ($input['scope'] ?? '') === 'user' ? 'user' : 'branch';
    $weekdays = array_values(array_intersect([1, 2, 3, 4, 5, 6, 7], array_map('intval', (array)($input['weekdays'] ?? []))));
    if (!$weekdays) throw new InvalidArgumentException('Pilih minimal satu hari.');
    $branchId = trim((string)($input['branchId'] ?? '')) ?: null;
    if ($branchId !== null) assertAccessibleBranch($pdo, $user, $branchId);
    $assignees = $scope === 'user' && is_array($input['assigneeIds'] ?? null) ? array_values(array_map('strval', $input['assigneeIds'])) : null;
    if ($assignees === []) throw new InvalidArgumentException('Pilih minimal satu orang, atau semua teknisi.');

    $values = [$title, $scope, $branchId, implode(',', $weekdays), $assignees === null ? null : json_encode($assignees), empty($input['isActive']) ? 0 : 1];
    $id = trim((string)($input['id'] ?? ''));
    if ($id !== '') {
        $pdo->prepare('UPDATE team_tasks SET title=?,scope=?,branch_id=?,weekdays=?,assignee_ids=?,is_active=? WHERE id=?')->execute([...$values, $id]);
    } else {
        $order = (int)$pdo->query('SELECT COALESCE(MAX(sort_order),0)+1 FROM team_tasks')->fetchColumn();
        $pdo->prepare('INSERT INTO team_tasks(title,scope,branch_id,weekdays,assignee_ids,is_active,id,sort_order,created_by) VALUES(?,?,?,?,?,?,?,?,?)')
            ->execute([...$values, generateId(), $order, $user['id']]);
    }
    return 'Tugas disimpan';
}

function teamTaskMoveUp(PDO $pdo, array $input): string {
    $ids = $pdo->query('SELECT id FROM team_tasks ORDER BY sort_order,created_at,id')->fetchAll(PDO::FETCH_COLUMN);
    $index = array_search((string)($input['id'] ?? ''), $ids, true);
    if ($index !== false && $index > 0) [$ids[$index - 1], $ids[$index]] = [$ids[$index], $ids[$index - 1]];
    $update = $pdo->prepare('UPDATE team_tasks SET sort_order=? WHERE id=?');
    foreach ($ids as $order => $id) $update->execute([$order + 1, $id]);
    return 'Urutan disimpan';
}

function teamLocationSave(PDO $pdo, array $user, array $input): string {
    $branchId = trim((string)($input['branchId'] ?? ''));
    assertAccessibleBranch($pdo, $user, $branchId);
    [$lat, $lng] = teamCoordinates($input);
    $radius = max(50, min(2000, (int)($input['radius'] ?? 150)));
    $pdo->prepare('INSERT INTO branch_locations(branch_id,latitude,longitude,radius_m,updated_by) VALUES(?,?,?,?,?)
        ON DUPLICATE KEY UPDATE latitude=VALUES(latitude),longitude=VALUES(longitude),radius_m=VALUES(radius_m),updated_by=VALUES(updated_by)')
        ->execute([$branchId, $lat, $lng, $radius, $user['id']]);
    return 'Lokasi cabang disimpan';
}

/** @return array{data: ?array, message: string} */
function handleTeamBoard(PDO $pdo, array $user, string $method, array $query, array $input): array {
    $canManage = authenticatedUserIsOwnerOrAdministrator($pdo, $user);
    if ($method === 'GET') {
        return ['data' => teamBoardPayload($pdo, $user, $canManage, trim((string)($query['branchId'] ?? 'ALL'))), 'message' => 'Success'];
    }
    if ($method !== 'POST') throw new DomainException('Method not allowed', 405);

    $type = (string)($input['type'] ?? '');
    if ($type === 'check-in' || $type === 'check-out') return ['data' => null, 'message' => teamAttendance($pdo, $user, $input, $type === 'check-out')];
    if ($type === 'task-check') return ['data' => null, 'message' => teamTaskCheck($pdo, $user, $canManage, $input)];
    if (!$canManage) throw new DomainException('Hanya Owner atau Administrator yang boleh mengatur tugas dan lokasi.', 403);
    if ($type === 'task-save') return ['data' => null, 'message' => teamTaskSave($pdo, $user, $input)];
    if ($type === 'task-up') return ['data' => null, 'message' => teamTaskMoveUp($pdo, $input)];
    if ($type === 'location') return ['data' => null, 'message' => teamLocationSave($pdo, $user, $input)];
    throw new InvalidArgumentException('Aksi tidak dikenal.');
}
