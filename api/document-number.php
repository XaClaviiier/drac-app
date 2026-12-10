<?php
/**
 * Aturan penomoran dokumen yang murni (tanpa DB), supaya bisa diuji sendiri.
 * Pemakai: nextDocumentNumber() di config.php.
 */

/** Kode cabang untuk nomor dokumen. Wajib ada: tidak ada fallback ke 'X'. */
function documentNumberBranchCode(array $branchCodes, string $branchId): string {
    $code = strtoupper(trim((string)($branchCodes[$branchId] ?? '')));
    if ($code === '') {
        throw new DomainException("Kode dokumen untuk cabang {$branchId} belum diatur. Atur kodenya di Pengaturan sebelum membuat dokumen.");
    }
    return $code;
}

function formatDocumentNumber(string $type, string $prefix, int $digits, string $branchCode, string $branchId, string $date, int $sequence): string {
    if ($type === 'sales_invoice') {
        $branchNumbers = ['BR-001' => '3', 'BR-002' => '2', 'BR-003' => '1'];
        return $branchCode . date('y', strtotime($date)) . ($branchNumbers[$branchId] ?? '0')
            . str_pad((string)$sequence, 3, '0', STR_PAD_LEFT);
    }
    return $prefix . $branchCode . date('ymd', strtotime($date)) . str_pad((string)$sequence, $digits, '0', STR_PAD_LEFT);
}

/**
 * Majukan penghitung sampai nomor belum dipakai dokumen lain.
 * Menyembuhkan penghitung yang tertinggal (impor backup, kode cabang kembar).
 */
function allocateUniqueDocumentNumber(callable $takeSequence, callable $format, callable $exists, int $maxAttempts = 200): string {
    for ($attempt = 0; $attempt < $maxAttempts; $attempt++) {
        $number = $format((int)$takeSequence());
        if (!$exists($number)) return $number;
    }
    throw new RuntimeException('Gagal membuat nomor dokumen unik setelah beberapa percobaan. Periksa kode cabang dan penghitung nomor.');
}
