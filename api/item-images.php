<?php
// Foto barang: satu file per barang, ukuran dibatasi agar disk hosting tidak cepat penuh.
// Browser memperkecil foto lebih dulu; batas di sini adalah pagar terakhir di server.

const ITEM_IMAGE_MAX_BYTES = 307200;   // 300 KB
const ITEM_IMAGE_MAX_SIDE = 1200;      // px, toleransi di atas target 800 px dari browser
const ITEM_IMAGE_MIME_EXT = ['image/jpeg' => 'jpg', 'image/webp' => 'webp'];

function itemImageDirectory(): string {
    // api/ berada di public_html/api, foto ditaruh di public_html/uploads/items
    // supaya disajikan langsung oleh Apache tanpa melewati PHP.
    return dirname(__DIR__) . '/uploads/items';
}

function itemImageUrl(?string $file): ?string {
    $file = (string)$file;
    return preg_match('/^[a-f0-9]{16}\.(jpg|webp)$/', $file) ? '/uploads/items/' . $file : null;
}

function ensureItemImageSchema(PDO $pdo): void {
    ensureTableColumn($pdo, 'items', 'image_path', 'VARCHAR(40) NULL AFTER technical_notes');
}

/** Validasi data URL dan kembalikan [biner, ekstensi]. Melempar InvalidArgumentException bila ditolak. */
function decodeItemImageDataUrl(string $dataUrl): array {
    if (!preg_match('#^data:(image/(?:jpeg|webp));base64,([A-Za-z0-9+/=]+)$#', $dataUrl, $m)) {
        throw new InvalidArgumentException('Format foto harus JPEG atau WebP');
    }
    // Cek panjang base64 lebih dulu supaya foto raksasa tidak perlu didecode.
    if (strlen($m[2]) > (int)ceil(ITEM_IMAGE_MAX_BYTES * 4 / 3) + 4) {
        throw new InvalidArgumentException('Ukuran foto maksimal 300 KB');
    }
    $binary = base64_decode($m[2], true);
    if ($binary === false || $binary === '') throw new InvalidArgumentException('Data foto tidak valid');
    if (strlen($binary) > ITEM_IMAGE_MAX_BYTES) throw new InvalidArgumentException('Ukuran foto maksimal 300 KB');
    $info = @getimagesizefromstring($binary);
    if (!$info || ($info['mime'] ?? '') !== $m[1]) throw new InvalidArgumentException('Isi file bukan foto yang valid');
    if ($info[0] > ITEM_IMAGE_MAX_SIDE || $info[1] > ITEM_IMAGE_MAX_SIDE) {
        throw new InvalidArgumentException('Dimensi foto maksimal ' . ITEM_IMAGE_MAX_SIDE . ' px');
    }
    return [$binary, ITEM_IMAGE_MIME_EXT[$m[1]]];
}

function deleteItemImageFile(?string $file): void {
    if (itemImageUrl($file) === null) return;
    $path = itemImageDirectory() . '/' . $file;
    if (is_file($path)) @unlink($path);
}

/** Simpan foto baru (atau hapus bila $dataUrl kosong) dan perbarui kolom items.image_path. */
function saveItemImage(PDO $pdo, string $itemId, ?string $dataUrl): ?string {
    ensureItemImageSchema($pdo);
    $stmt = $pdo->prepare('SELECT image_path FROM items WHERE id=? LIMIT 1');
    $stmt->execute([$itemId]);
    $row = $stmt->fetch();
    if (!$row) throw new DomainException('Barang tidak ditemukan', 404);
    $oldFile = $row['image_path'] ?? null;

    $newFile = null;
    if ($dataUrl !== null && $dataUrl !== '') {
        [$binary, $extension] = decodeItemImageDataUrl($dataUrl);
        $directory = itemImageDirectory();
        if (!is_dir($directory) && !@mkdir($directory, 0755, true) && !is_dir($directory)) {
            throw new RuntimeException('Folder foto barang tidak bisa dibuat');
        }
        $newFile = bin2hex(random_bytes(8)) . '.' . $extension;
        if (file_put_contents($directory . '/' . $newFile, $binary, LOCK_EX) === false) {
            throw new RuntimeException('Foto gagal disimpan');
        }
    }
    try {
        $pdo->prepare('UPDATE items SET image_path=? WHERE id=?')->execute([$newFile, $itemId]);
    } catch (Throwable $e) {
        deleteItemImageFile($newFile);
        throw $e;
    }
    deleteItemImageFile($oldFile);
    return itemImageUrl($newFile);
}
