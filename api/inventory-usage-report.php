<?php

/**
 * Pemakaian barang persediaan per cabang: penjualan + pemakaian internal dikurangi pembatalan faktur.
 * Penerimaan, transfer, penyesuaian, opname, dan pergerakan void tidak dihitung.
 *
 * @param array<int,array{id:string,branchId:string}> $warehouses gudang yang boleh dilihat aktor
 * @return list<array{itemId:string,branchId:string,usedQty:int,soldQty:int,movementCount:int,avgPerWeek:float,lastUsedAt:?string}>
 */
function inventoryUsageReport(PDO $pdo, array $warehouses, string $warehouseId, string $dateFrom, string $dateTo): array {
    $warehouseMap = array_column($warehouses, null, 'id');
    $warehouseIds = $warehouseId !== '' ? [$warehouseId] : array_keys($warehouseMap);
    $warehouseIds = array_values(array_filter(array_map('strval', $warehouseIds), fn($id) => isset($warehouseMap[$id])));
    if (!$warehouseIds) return [];
    $marks = implode(',', array_fill(0, count($warehouseIds), '?'));
    $collate = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' COLLATE utf8mb4_unicode_ci' : '';
    $effective = 'COALESCE(m.occurred_at,m.created_at)';
    $warehouseColumn = "(CASE WHEN m.movement_type='reversal' THEN m.destination_warehouse_id ELSE m.source_warehouse_id END)";
    $query = $pdo->prepare("SELECT m.item_id AS item_id, $warehouseColumn AS wid,
            SUM(CASE WHEN m.movement_type='reversal' THEN -m.quantity ELSE m.quantity END) AS net_qty,
            SUM(CASE WHEN m.movement_type='sale' THEN m.quantity WHEN m.movement_type='reversal' THEN -m.quantity ELSE 0 END) AS sold_qty,
            SUM(CASE WHEN m.movement_type='reversal' THEN 0 ELSE 1 END) AS used_count,
            MAX(CASE WHEN m.movement_type='reversal' THEN NULL ELSE $effective END) AS last_used
        FROM stock_movements m JOIN items i ON i.id=m.item_id$collate
        WHERE m.is_voided=0 AND i.type='Persediaan' AND m.quantity<>0
        AND (m.movement_type IN ('sale','usage') OR (m.movement_type='reversal' AND m.reference_type='sales_invoice'))
        AND $effective>=? AND $effective<=?
        AND $warehouseColumn IN ($marks)
        GROUP BY m.item_id, $warehouseColumn");
    $query->execute(array_merge([$dateFrom . ' 00:00:00', $dateTo . ' 23:59:59'], $warehouseIds));

    $days = max(1, (int)floor((strtotime($dateTo) - strtotime($dateFrom)) / 86400) + 1);
    $weeks = $days / 7;
    $byBranchItem = [];
    foreach ($query->fetchAll() as $row) {
        $branchId = (string)$warehouseMap[(string)$row['wid']]['branchId'];
        $key = $branchId . '|' . $row['item_id'];
        $entry = $byBranchItem[$key] ?? ['itemId' => (string)$row['item_id'], 'branchId' => $branchId, 'net' => 0, 'sold' => 0, 'count' => 0, 'last' => null];
        $entry['net'] += (int)$row['net_qty'];
        $entry['sold'] += (int)$row['sold_qty'];
        $entry['count'] += (int)$row['used_count'];
        if ($row['last_used'] !== null && ($entry['last'] === null || $row['last_used'] > $entry['last'])) $entry['last'] = $row['last_used'];
        $byBranchItem[$key] = $entry;
    }
    $rows = [];
    foreach ($byBranchItem as $entry) {
        $used = max(0, $entry['net']);
        $rows[] = [
            'itemId' => $entry['itemId'], 'branchId' => $entry['branchId'], 'usedQty' => $used, 'soldQty' => max(0, $entry['sold']),
            'movementCount' => $entry['count'], 'avgPerWeek' => round($used / $weeks, 1), 'lastUsedAt' => $entry['last'],
        ];
    }
    usort($rows, fn($a, $b) => [$b['usedQty'], $a['itemId'], $a['branchId']] <=> [$a['usedQty'], $b['itemId'], $b['branchId']]);
    return $rows;
}

/**
 * Barang masuk per cabang dalam rentang tanggal: penerimaan barang dan transfer masuk.
 *
 * @param array<int,array{id:string,branchId:string}> $warehouses gudang yang boleh dilihat aktor
 * @return list<array{itemId:string,branchId:string,receivedQty:int,lastReceivedAt:?string}>
 */
function inventoryInboundReport(PDO $pdo, array $warehouses, string $warehouseId, string $dateFrom, string $dateTo): array {
    $warehouseMap = array_column($warehouses, null, 'id');
    $warehouseIds = $warehouseId !== '' ? [$warehouseId] : array_keys($warehouseMap);
    $warehouseIds = array_values(array_filter(array_map('strval', $warehouseIds), fn($id) => isset($warehouseMap[$id])));
    if (!$warehouseIds) return [];
    $marks = implode(',', array_fill(0, count($warehouseIds), '?'));
    $collate = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' COLLATE utf8mb4_unicode_ci' : '';
    $effective = 'COALESCE(m.occurred_at,m.created_at)';
    $query = $pdo->prepare("SELECT m.item_id AS item_id, m.destination_warehouse_id AS wid, SUM(m.quantity) AS qty, MAX($effective) AS last_in
        FROM stock_movements m JOIN items i ON i.id=m.item_id$collate
        WHERE m.is_voided=0 AND i.type='Persediaan' AND m.quantity>0 AND m.movement_type IN ('receipt','transfer_receive')
        AND $effective>=? AND $effective<=? AND m.destination_warehouse_id IN ($marks)
        GROUP BY m.item_id, m.destination_warehouse_id");
    $query->execute(array_merge([$dateFrom . ' 00:00:00', $dateTo . ' 23:59:59'], $warehouseIds));
    $byBranchItem = [];
    foreach ($query->fetchAll() as $row) {
        $branchId = (string)$warehouseMap[(string)$row['wid']]['branchId'];
        $key = $branchId . '|' . $row['item_id'];
        $entry = $byBranchItem[$key] ?? ['itemId' => (string)$row['item_id'], 'branchId' => $branchId, 'receivedQty' => 0, 'lastReceivedAt' => null];
        $entry['receivedQty'] += (int)$row['qty'];
        if ($entry['lastReceivedAt'] === null || $row['last_in'] > $entry['lastReceivedAt']) $entry['lastReceivedAt'] = (string)$row['last_in'];
        $byBranchItem[$key] = $entry;
    }
    return array_values($byBranchItem);
}
