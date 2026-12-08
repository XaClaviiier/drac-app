<?php
// Minimum stok per cabang. Cabang tanpa baris memakai items.minimum_stock (global).
// Baris dengan minimum 0 berarti barang sengaja tidak dipantau di cabang itu.

const ITEM_BRANCH_MINIMUM_MAX = 2147483647;

function ensureItemBranchMinimumSchema(PDO $pdo): void {
    runVersionedApiBootstrap($pdo, 'item_branch_minimums_v1', static function(PDO $pdo): void {
        $pdo->exec("CREATE TABLE IF NOT EXISTS item_branch_minimums (
            item_id VARCHAR(20) NOT NULL,
            branch_id VARCHAR(20) NOT NULL,
            minimum_stock INT NOT NULL DEFAULT 0,
            target_stock INT NULL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (item_id, branch_id),
            INDEX idx_item_branch_minimum_branch (branch_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    });
}

/** @return int|null null bila kosong; melempar InvalidArgumentException bila bukan bilangan bulat 0..2147483647. */
function itemBranchMinimumNumber(mixed $value, string $label): ?int {
    if ($value === null || $value === '') return null;
    if (is_int($value)) $number = $value;
    elseif (is_string($value) && preg_match('/^\d{1,10}$/', trim($value))) $number = (int)trim($value);
    elseif (is_float($value) && floor($value) === $value) $number = (int)$value;
    else throw new InvalidArgumentException($label . ' harus bilangan bulat antara 0 dan ' . ITEM_BRANCH_MINIMUM_MAX);
    if ($number < 0 || $number > ITEM_BRANCH_MINIMUM_MAX) {
        throw new InvalidArgumentException($label . ' harus bilangan bulat antara 0 dan ' . ITEM_BRANCH_MINIMUM_MAX);
    }
    return $number;
}

/**
 * Validasi daftar minimum per cabang dari klien.
 * Baris dengan minimum kosong dilewati (cabang itu memakai minimum global).
 * @return list<array{branchId:string,minimumStock:int,targetStock:?int}>
 */
function parseItemBranchMinimums(mixed $input, array $allowedBranchIds): array {
    if (!is_array($input)) throw new InvalidArgumentException('Minimum per cabang tidak valid');
    $allowed = array_fill_keys(array_map('strval', $allowedBranchIds), true);
    $seen = [];
    $rows = [];
    foreach ($input as $entry) {
        if (!is_array($entry)) throw new InvalidArgumentException('Minimum per cabang tidak valid');
        $branchId = trim((string)($entry['branchId'] ?? ''));
        if ($branchId === '' || !isset($allowed[$branchId])) throw new DomainException('Cabang tidak dapat diakses', 403);
        if (isset($seen[$branchId])) throw new InvalidArgumentException('Cabang minimum stok tidak boleh duplikat');
        $seen[$branchId] = true;
        $minimum = itemBranchMinimumNumber($entry['minimumStock'] ?? null, 'Stok minimum');
        if ($minimum === null) continue;
        $target = itemBranchMinimumNumber($entry['targetStock'] ?? null, 'Target stok');
        if ($target !== null && $target < $minimum) throw new InvalidArgumentException('Target stok tidak boleh lebih kecil dari stok minimum');
        $rows[] = ['branchId' => $branchId, 'minimumStock' => $minimum, 'targetStock' => $target];
    }
    return $rows;
}

/**
 * Ganti minimum per cabang untuk cabang yang boleh diakses aktor. Baris cabang lain tidak disentuh.
 * @param list<array{branchId:string,minimumStock:int,targetStock:?int}> $rows hasil parseItemBranchMinimums
 */
function replaceItemBranchMinimums(PDO $pdo, string $itemId, array $rows, array $allowedBranchIds): void {
    $allowedBranchIds = array_values(array_map('strval', $allowedBranchIds));
    if (!$allowedBranchIds) return;
    $marks = implode(',', array_fill(0, count($allowedBranchIds), '?'));
    $delete = $pdo->prepare("DELETE FROM item_branch_minimums WHERE item_id=? AND branch_id IN ($marks)");
    $delete->execute(array_merge([$itemId], $allowedBranchIds));
    $insert = $pdo->prepare('INSERT INTO item_branch_minimums(item_id,branch_id,minimum_stock,target_stock) VALUES(?,?,?,?)');
    foreach ($rows as $row) $insert->execute([$itemId, $row['branchId'], $row['minimumStock'], $row['targetStock']]);
}

/**
 * @param list<string> $itemIds
 * @return array<string,list<array{branchId:string,minimumStock:int,targetStock:?int}>>
 */
function loadItemBranchMinimums(PDO $pdo, array $itemIds, array $allowedBranchIds): array {
    $itemIds = array_values(array_map('strval', $itemIds));
    $allowedBranchIds = array_values(array_map('strval', $allowedBranchIds));
    if (!$itemIds || !$allowedBranchIds) return [];
    $result = [];
    foreach (array_chunk($itemIds, 500) as $chunk) {
        $itemMarks = implode(',', array_fill(0, count($chunk), '?'));
        $branchMarks = implode(',', array_fill(0, count($allowedBranchIds), '?'));
        $stmt = $pdo->prepare("SELECT item_id,branch_id,minimum_stock,target_stock FROM item_branch_minimums
            WHERE item_id IN ($itemMarks) AND branch_id IN ($branchMarks) ORDER BY item_id,branch_id");
        $stmt->execute(array_merge($chunk, $allowedBranchIds));
        foreach ($stmt->fetchAll() as $row) {
            $result[(string)$row['item_id']][] = [
                'branchId' => (string)$row['branch_id'],
                'minimumStock' => (int)$row['minimum_stock'],
                'targetStock' => $row['target_stock'] === null ? null : (int)$row['target_stock'],
            ];
        }
    }
    return $result;
}
