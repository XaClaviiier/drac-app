<?php
// Jurnal GL untuk selisih Stok Opname satu langkah, dipakai saat simpan opname
// dan oleh perbaikan data lama yang dulu terposting tanpa jurnal.

/**
 * Posting jurnal selisih opname untuk penyesuaian terkait.
 * $values berisi nilai bertanda per barang (selisih x HPP): positif menambah
 * persediaan, negatif mengurangi. Mengembalikan null bila total nilainya nol.
 */
function postStockOpnameVarianceJournal(PDO $pdo, string $branchId, string $adjustmentId, string $adjustmentNumber, string $orderNumber, string $date, array $values, ?string $actorId): ?string {
    $increase = 0.0;
    $decrease = 0.0;
    foreach ($values as $value) {
        if ($value > 0) $increase += $value; else $decrease += -$value;
    }
    $increase = round($increase, 2);
    $decrease = round($decrease, 2);
    if ($increase <= 0 && $decrease <= 0) return null;
    $defaults = getDefaultAccountSettings($pdo, $branchId);
    $inventory = resolveDefaultCoaId($pdo, $defaults, 'inventoryCoaId', '110401');
    $variance = resolveDefaultCoaId($pdo, $defaults, 'stockVarianceCoaId') ?: resolveDefaultCoaId($pdo, $defaults, 'inventoryAdjustmentCoaId', '6002');
    if ($inventory === '' || $variance === '') throw new InvalidArgumentException('Akun Persediaan atau Beban Selisih Stok belum diatur di Pengaturan > Akun Default');
    $lines = [];
    if ($increase > 0) $lines[] = [$inventory, $increase, 0, 'Penambahan persediaan dari opname'];
    if ($decrease > 0) $lines[] = [$variance, $decrease, 0, 'Beban selisih stok opname'];
    if ($decrease > 0) $lines[] = [$inventory, 0, $decrease, 'Pengurangan persediaan dari opname'];
    if ($increase > 0) $lines[] = [$variance, 0, $increase, 'Kredit selisih stok opname'];
    return postOperationalJournal($pdo, $date, 'Stok opname '.$orderNumber.' ('.$adjustmentNumber.')', $branchId, 'stock_adjustment', $adjustmentId, 'ADJUSTMENT', $lines, $actorId);
}

/**
 * Perbaikan satu kali: buat jurnal untuk opname satu langkah yang sudah
 * diterapkan sebelum jurnal GL ditambahkan. Nilai memakai HPP yang tercatat di
 * mutasi opname (cadangan: estimasi HPP pada tanggal opname). Tiap dokumen
 * diproses dalam transaksinya sendiri; yang gagal dicatat sebagai 'skipped'
 * di stock_opname_journal_repair_audit dan tidak menghentikan API. Opname yang
 * dilewati akan mendapat jurnal saat disimpan ulang dari aplikasi.
 */
function repairSimpleStockOpnameJournals(PDO $pdo): array {
    $candidateSql = "SELECT o.id order_id,o.order_number,o.branch_id,o.warehouse_id,o.end_date,
            r.id result_id,a.id adjustment_id,a.adjustment_number,COALESCE(a.posted_by,a.created_by) actor_id
        FROM stock_count_orders o
        JOIN stock_count_results r ON r.order_id=o.id
        JOIN stock_adjustments a ON a.id=r.adjustment_id
        WHERE o.entry_mode='simple' AND r.status='Posted' AND a.status='Posted' AND a.adjustment_type='stock_opname'
          AND NOT EXISTS(SELECT 1 FROM journal_postings p WHERE p.source_type='stock_adjustment' AND p.source_id=a.id AND p.posting_key='ADJUSTMENT')";
    $candidates = $pdo->query($candidateSql.' ORDER BY o.end_date,o.order_number')->fetchAll(PDO::FETCH_ASSOC);
    $audit = $pdo->prepare('INSERT INTO stock_opname_journal_repair_audit(adjustment_id,adjustment_number,order_number,status,journal_id,inventory_value,message) VALUES(?,?,?,?,?,?,?)');
    $summary = ['posted' => 0, 'zero' => 0, 'skipped' => 0];
    foreach ($candidates as $candidate) {
        $pdo->beginTransaction();
        try {
            lockInventoryMutation($pdo);
            $lock = $pdo->prepare('SELECT id FROM stock_count_orders WHERE id=? FOR UPDATE');
            $lock->execute([$candidate['order_id']]);
            // Dokumen bisa berubah sejak daftar dibaca; periksa ulang setelah dikunci.
            $recheck = $pdo->prepare($candidateSql.' AND o.id=?');
            $recheck->execute([$candidate['order_id']]);
            $row = $recheck->fetch(PDO::FETCH_ASSOC);
            if (!$row) { $pdo->commit(); continue; }

            $movements = $pdo->prepare("SELECT item_id,source_warehouse_id,destination_warehouse_id,quantity,unit_cost FROM stock_movements
                WHERE reference_type='stock_opname' AND reference_id=? AND is_voided=0");
            $movements->execute([$row['result_id']]);
            $ledger = [];
            $values = [];
            foreach ($movements->fetchAll(PDO::FETCH_ASSOC) as $move) {
                $itemId = (string)$move['item_id'];
                $quantity = (int)$move['quantity'];
                $delta = ((string)$move['destination_warehouse_id'] === (string)$row['warehouse_id'] ? $quantity : 0)
                    - ((string)$move['source_warehouse_id'] === (string)$row['warehouse_id'] ? $quantity : 0);
                $cost = (float)($move['unit_cost'] ?? 0);
                if ($cost <= 0) $cost = max(0.0, estimateInventoryUnitCost($pdo, $itemId, (string)$row['warehouse_id'], (string)$row['end_date']));
                $ledger[$itemId] = ($ledger[$itemId] ?? 0) + $delta;
                $values[] = $delta * $cost;
            }
            // Hanya dokumen yang mutasinya sama persis dengan hasil hitung yang dijurnal.
            $items = $pdo->prepare('SELECT item_id,variance FROM stock_count_result_items WHERE result_id=? AND variance IS NOT NULL AND variance<>0');
            $items->execute([$row['result_id']]);
            foreach ($items->fetchAll(PDO::FETCH_ASSOC) as $item) {
                $itemId = (string)$item['item_id'];
                if (($ledger[$itemId] ?? 0) !== (int)$item['variance']) throw new DomainException('Mutasi opname tidak sesuai hasil hitung barang '.$itemId);
                unset($ledger[$itemId]);
            }
            if (array_filter($ledger)) throw new DomainException('Ada mutasi opname tanpa baris hasil hitung');

            $inventoryValue = round(array_sum($values), 2);
            $journalId = postStockOpnameVarianceJournal($pdo, (string)$row['branch_id'], (string)$row['adjustment_id'], (string)$row['adjustment_number'],
                (string)$row['order_number'], (string)$row['end_date'], $values, $row['actor_id'] !== null ? (string)$row['actor_id'] : null);
            $status = $journalId === null ? 'zero' : 'posted';
            $audit->execute([$row['adjustment_id'], $row['adjustment_number'], $row['order_number'], $status, $journalId, $inventoryValue, $journalId === null ? 'Nilai selisih nol; tidak ada jurnal' : null]);
            $pdo->commit();
            $summary[$status]++;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            $summary['skipped']++;
            try {
                $audit->execute([$candidate['adjustment_id'], $candidate['adjustment_number'], $candidate['order_number'], 'skipped', null, null, substr($e->getMessage(), 0, 500)]);
            } catch (Throwable $auditError) {
                // Kegagalan mencatat audit tidak boleh membuat seluruh API gagal start.
                error_log('[opname journal repair] '.$candidate['adjustment_number'].': '.$e->getMessage());
            }
        }
    }
    return $summary;
}
