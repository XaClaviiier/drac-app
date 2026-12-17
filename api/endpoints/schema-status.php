<?php
// GET /api/schema-status — Owner/Administrator only (guard in index.php).
// Read-only: reports which bootstrap migrations are recorded and whether key columns exist.
if ($method !== 'GET') respondError('Metode tidak didukung', 405);

$expectedKeys = array_keys($GLOBALS['drac_api_bootstrap_keys'] ?? []);
$columnChecks = [
    ['sales_invoices', 'billing_treatment'],
    ['sales_invoices', 'goodwill_reason'],
    ['work_orders', 'billing_treatment'],
];

respondSuccess(array_merge(
    apiSchemaStatus($pdo, $expectedKeys, $columnChecks),
    ['checkedAt' => date('Y-m-d H:i:s')]
));
