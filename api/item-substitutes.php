<?php
// Daftar part pengganti per barang. Dua arah: pasangan baliknya dibuat sebagai 'Unchecked'
// (Perlu verifikasi) dengan kesesuaian dan catatan sendiri.

function ensureItemSubstituteSchema(PDO $pdo): void {
    $pdo->exec("CREATE TABLE IF NOT EXISTS item_substitutes(id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,item_id VARCHAR(64) NOT NULL,substitute_item_id VARCHAR(64) NULL,part_number VARCHAR(100) NOT NULL,fit_type VARCHAR(20) NOT NULL DEFAULT 'Exact',notes VARCHAR(500) NULL,sort_order INT NOT NULL DEFAULT 0,INDEX idx_isub_item(item_id),INDEX idx_isub_substitute(substitute_item_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
}

/** @return array<int,array{substituteItemId:?string,partNumber:string,fitType:string,notes:?string}> */
function normalizeItemSubstitutes(array $rawRows, string $itemId): array {
    $rows = [];
    $seen = [];
    foreach ($rawRows as $row) {
        $substituteItemId = trim((string)($row['substituteItemId'] ?? '')) ?: null;
        $partNumber = strtoupper(trim((string)($row['partNumber'] ?? '')));
        $fitType = (string)($row['fitType'] ?? '');
        $notes = trim((string)($row['notes'] ?? '')) ?: null;
        if ($substituteItemId === $itemId) continue;
        if ($partNumber === '') throw new InvalidArgumentException('Nomor part pengganti wajib diisi');
        if (strlen($partNumber) > 100) throw new InvalidArgumentException('Nomor part pengganti maksimal 100 karakter');
        if (!in_array($fitType, ['Exact', 'Modify', 'Unchecked'], true)) throw new InvalidArgumentException("Kesesuaian part pengganti {$partNumber} tidak valid");
        if ($notes !== null && strlen($notes) > 500) throw new InvalidArgumentException("Catatan part pengganti {$partNumber} maksimal 500 karakter");
        if ($fitType === 'Modify' && $notes === null) throw new InvalidArgumentException("Isi catatan perubahan untuk part pengganti {$partNumber}");
        if (isset($seen[$partNumber])) continue;
        $seen[$partNumber] = true;
        $rows[] = ['substituteItemId' => $substituteItemId, 'partNumber' => $partNumber, 'fitType' => $fitType, 'notes' => $notes];
    }
    return $rows;
}

function replaceItemSubstitutes(PDO $pdo, string $itemId, array $rawRows): void {
    $rows = normalizeItemSubstitutes($rawRows, $itemId);
    $itemCheck = $pdo->prepare("SELECT 1 FROM items WHERE id=?");
    $insert = $pdo->prepare("INSERT INTO item_substitutes(item_id,substitute_item_id,part_number,fit_type,notes,sort_order) VALUES(?,?,?,?,?,?)");
    $linked = $pdo->prepare("SELECT substitute_item_id FROM item_substitutes WHERE item_id=? AND substitute_item_id IS NOT NULL");
    $linked->execute([$itemId]);
    $previousIds = $linked->fetchAll(PDO::FETCH_COLUMN);
    $pdo->prepare("DELETE FROM item_substitutes WHERE item_id=?")->execute([$itemId]);
    foreach ($rows as $position => $row) {
        if ($row['substituteItemId'] !== null) {
            $itemCheck->execute([$row['substituteItemId']]);
            if (!$itemCheck->fetchColumn()) throw new InvalidArgumentException("Barang pengganti {$row['partNumber']} tidak ditemukan");
        }
        $insert->execute([$itemId, $row['substituteItemId'], $row['partNumber'], $row['fitType'], $row['notes'], $position]);
    }
    $currentIds = array_values(array_filter(array_column($rows, 'substituteItemId')));
    syncReverseItemSubstitutes($pdo, $itemId, array_values(array_diff($currentIds, $previousIds)), array_values(array_diff($previousIds, $currentIds)));
}

/** Hanya pasangan yang baru ditambah atau dihapus yang disentuh, jadi penghapusan di sisi balik tidak hidup lagi. */
function syncReverseItemSubstitutes(PDO $pdo, string $itemId, array $addedIds, array $removedIds): void {
    if ($addedIds) {
        $codeQuery = $pdo->prepare("SELECT code FROM items WHERE id=?");
        $codeQuery->execute([$itemId]);
        $code = strtoupper((string)$codeQuery->fetchColumn());
        $exists = $pdo->prepare("SELECT 1 FROM item_substitutes WHERE item_id=? AND (substitute_item_id=? OR part_number=?)");
        $next = $pdo->prepare("SELECT COALESCE(MAX(sort_order),-1)+1 FROM item_substitutes WHERE item_id=?");
        $insert = $pdo->prepare("INSERT INTO item_substitutes(item_id,substitute_item_id,part_number,fit_type,notes,sort_order) VALUES(?,?,?,'Unchecked',NULL,?)");
        foreach ($addedIds as $otherId) {
            $exists->execute([$otherId, $itemId, $code]);
            if ($exists->fetchColumn()) continue;
            $next->execute([$otherId]);
            $insert->execute([$otherId, $itemId, $code, (int)$next->fetchColumn()]);
        }
    }
    // Pasangan balik yang sudah diverifikasi dipertahankan.
    $remove = $pdo->prepare("DELETE FROM item_substitutes WHERE item_id=? AND substitute_item_id=? AND fit_type='Unchecked'");
    foreach ($removedIds as $otherId) $remove->execute([$otherId, $itemId]);
}

/** @return array<string,array<int,array<string,?string>>> baris per item_id */
function loadItemSubstitutes(PDO $pdo): array {
    $byItem = [];
    $rows = $pdo->query("SELECT item_id,substitute_item_id,part_number,fit_type,notes FROM item_substitutes ORDER BY item_id,sort_order,id")->fetchAll();
    foreach ($rows as $row) {
        $byItem[$row['item_id']][] = ['substituteItemId' => $row['substitute_item_id'], 'partNumber' => $row['part_number'], 'fitType' => $row['fit_type'], 'notes' => $row['notes']];
    }
    return $byItem;
}

/** Barang Pending digabung ke barang tujuan: daftarnya dan rujukan kepadanya ikut pindah. */
function mergeItemSubstitutes(PDO $pdo, string $sourceId, string $targetId): void {
    $pdo->prepare("UPDATE item_substitutes s LEFT JOIN item_substitutes t ON t.item_id=? AND t.part_number=s.part_number SET s.item_id=? WHERE s.item_id=? AND t.id IS NULL")->execute([$targetId, $targetId, $sourceId]);
    $pdo->prepare("DELETE FROM item_substitutes WHERE item_id=?")->execute([$sourceId]);
    $pdo->prepare("UPDATE item_substitutes SET substitute_item_id=? WHERE substitute_item_id=?")->execute([$targetId, $sourceId]);
    $pdo->prepare("DELETE FROM item_substitutes WHERE item_id=? AND substitute_item_id=?")->execute([$targetId, $targetId]);
}

/** Barang dihapus: barang lain tetap menyimpan nomor part-nya sebagai teks. */
function deleteItemSubstitutes(PDO $pdo, string $itemId): void {
    $pdo->prepare("DELETE FROM item_substitutes WHERE item_id=?")->execute([$itemId]);
    $pdo->prepare("DELETE FROM item_substitutes WHERE substitute_item_id=? AND fit_type='Unchecked'")->execute([$itemId]);
    $pdo->prepare("UPDATE item_substitutes SET substitute_item_id=NULL WHERE substitute_item_id=?")->execute([$itemId]);
}
