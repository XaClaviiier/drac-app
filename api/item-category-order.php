<?php
// Urutan Master Kategori, setara Master Merek: otomatis (barang terbanyak) atau manual.
// Kode kategori TIDAK ikut diubah karena menjadi awalan kode barang.
// Kategori "LAIN-LAIN" selalu paling bawah di kedua mode.

function ensureItemCategoryOrderSchema(PDO $pdo): void {
    $pdo->exec("CREATE TABLE IF NOT EXISTS item_category_order (category_id VARCHAR(64) PRIMARY KEY, sort_order INT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->exec("CREATE TABLE IF NOT EXISTS item_category_settings (id TINYINT PRIMARY KEY, order_mode VARCHAR(10) NOT NULL DEFAULT 'auto') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
}

function itemCategoryOrderMode(PDO $pdo): string {
    return $pdo->query("SELECT order_mode FROM item_category_settings WHERE id=1")->fetchColumn() === 'manual' ? 'manual' : 'auto';
}

function itemCategoryRows(PDO $pdo): array {
    $mode = itemCategoryOrderMode($pdo);
    $order = $mode === 'manual'
        ? "COALESCE(o.sort_order,999999),c.name"
        : "(SELECT COUNT(*) FROM items i WHERE i.category_id=c.id) DESC,c.name";
    $rows = $pdo->query("SELECT c.* FROM item_categories c LEFT JOIN item_category_order o ON o.category_id=c.id ORDER BY UPPER(c.name) LIKE 'LAIN%',$order")->fetchAll();
    foreach ($rows as $index => &$row) {
        $row['isActive'] = (bool)$row['is_active'];
        $row['sortOrder'] = $index + 1;
        $row['orderMode'] = $mode;
    }
    unset($row);
    return $rows;
}

function saveItemCategoryOrder(PDO $pdo, array $ids): void {
    $pdo->beginTransaction();
    try {
        $pdo->exec("DELETE FROM item_category_order");
        $insert = $pdo->prepare("INSERT INTO item_category_order(category_id,sort_order) VALUES(?,?)");
        foreach ($ids as $index => $categoryId) $insert->execute([$categoryId, $index + 1]);
        $pdo->commit();
    } catch (Throwable $e) { $pdo->rollBack(); throw $e; }
}

// Pindah ke mode manual berangkat dari urutan yang sedang tampil.
function setItemCategoryOrderMode(PDO $pdo, string $mode): void {
    $ids = array_column(itemCategoryRows($pdo), 'id');
    $pdo->prepare("INSERT INTO item_category_settings(id,order_mode) VALUES(1,?) ON DUPLICATE KEY UPDATE order_mode=VALUES(order_mode)")->execute([$mode === 'manual' ? 'manual' : 'auto']);
    if ($mode === 'manual') saveItemCategoryOrder($pdo, $ids);
}

// Hanya berlaku di mode manual; posisi mulai 1, kategori lain bergeser.
function moveItemCategory(PDO $pdo, string $categoryId, int $position): void {
    if ($position < 1 || itemCategoryOrderMode($pdo) !== 'manual') return;
    $ids = array_values(array_diff(array_column(itemCategoryRows($pdo), 'id'), [$categoryId]));
    array_splice($ids, min(count($ids), $position - 1), 0, [$categoryId]);
    saveItemCategoryOrder($pdo, $ids);
}
