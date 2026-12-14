<?php
// Urutan Master Kategori: maksimal 5 favorit (urut saat ditandai), sisanya A-Z.
// Kode kategori TIDAK ikut diubah karena menjadi awalan kode barang.
// Kategori "LAIN-LAIN" selalu paling bawah.

const ITEM_CATEGORY_FAVORITE_LIMIT = 5;

function ensureItemCategoryOrderSchema(PDO $pdo): void {
    $pdo->exec("CREATE TABLE IF NOT EXISTS item_category_favorites (category_id VARCHAR(64) PRIMARY KEY, sort_order INT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
}

function itemCategoryRows(PDO $pdo): array {
    $rows = $pdo->query("SELECT c.*, f.sort_order AS favorite_order FROM item_categories c LEFT JOIN item_category_favorites f ON f.category_id=c.id ORDER BY UPPER(c.name) LIKE 'LAIN%', f.sort_order IS NULL, f.sort_order, UPPER(c.name)")->fetchAll();
    foreach ($rows as &$row) {
        $row['isActive'] = (bool)$row['is_active'];
        $row['isFavorite'] = $row['favorite_order'] !== null;
    }
    unset($row);
    return $rows;
}

// Mengembalikan false bila sudah ada 5 favorit.
function setItemCategoryFavorite(PDO $pdo, string $categoryId, bool $favorite): bool {
    if (!$favorite) {
        $pdo->prepare("DELETE FROM item_category_favorites WHERE category_id=?")->execute([$categoryId]);
        return true;
    }
    $ids = $pdo->query("SELECT category_id FROM item_category_favorites")->fetchAll(PDO::FETCH_COLUMN);
    if (in_array($categoryId, $ids, true)) return true;
    if (count($ids) >= ITEM_CATEGORY_FAVORITE_LIMIT) return false;
    $next = (int)$pdo->query("SELECT COALESCE(MAX(sort_order),0)+1 FROM item_category_favorites")->fetchColumn();
    $pdo->prepare("INSERT INTO item_category_favorites(category_id,sort_order) VALUES(?,?)")->execute([$categoryId, $next]);
    return true;
}
