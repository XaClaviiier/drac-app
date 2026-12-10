<?php
// Fixture murni: tanpa DB dan tanpa api/config.php.
require __DIR__.'/../../api/document-number.php';

$result = [];
$thrown = static function (callable $fn): bool {
    try { $fn(); return false; } catch (DomainException $error) { return true; }
};

// Kode cabang wajib ada; tidak boleh jatuh ke 'X'.
$codes = ['BR-001' => 'D', 'BR-002' => ' c ', 'BR-004' => '   '];
$result['codeNormalized'] = documentNumberBranchCode($codes, 'BR-002');
$result['codeMissingRejected'] = $thrown(fn() => documentNumberBranchCode($codes, 'BR-009'));
$result['codeBlankRejected'] = $thrown(fn() => documentNumberBranchCode($codes, 'BR-004'));
$result['codeMessageNamesBranch'] = (function () use ($codes) {
    try { documentNumberBranchCode($codes, 'BR-009'); return ''; }
    catch (DomainException $error) { return $error->getMessage(); }
})();

// Format nomor tetap sama dengan perilaku lama untuk cabang bernomor.
$result['wo'] = formatDocumentNumber('work_order', 'WO-', 3, 'D', 'BR-001', '2026-12-10', 7);
$result['woDigits5'] = formatDocumentNumber('work_order', 'WO-', 5, 'C', 'BR-002', '2026-01-02', 12);
$result['invoice'] = formatDocumentNumber('sales_invoice', 'INV-', 3, 'D', 'BR-001', '2026-12-10', 7);
$result['invoiceBranch2'] = formatDocumentNumber('sales_invoice', 'INV-', 3, 'C', 'BR-002', '2026-12-10', 15);

// Penghitung dimajukan sampai nomor belum dipakai.
$taken = ['WO-D261210001' => true, 'WO-D261210002' => true];
$calls = 0;
$number = allocateUniqueDocumentNumber(
    function () use (&$calls) { return ++$calls; },
    fn(int $sequence) => 'WO-D261210'.str_pad((string)$sequence, 3, '0', STR_PAD_LEFT),
    fn(string $candidate) => isset($taken[$candidate])
);
$result['uniqueNumber'] = $number;
$result['uniqueCalls'] = $calls;

// Jika semua nomor terpakai, berhenti dengan error (tidak loop selamanya).
$result['exhaustedRejected'] = (function () {
    try {
        allocateUniqueDocumentNumber(fn() => 1, fn(int $s) => 'X'.$s, fn() => true, 5);
        return false;
    } catch (RuntimeException $error) { return true; }
})();

echo json_encode($result);
