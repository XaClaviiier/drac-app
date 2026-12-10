import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const run = () => {
  const fixture = fileURLToPath(new URL('./fixtures/work-order-status-transition.php', import.meta.url));
  return JSON.parse(execFileSync(process.env.PHP_BINARY || 'php', [fixture], { encoding: 'utf8' }));
};

test('perubahan status WO tercatat di status_log dengan pelaku, alasan, dan waktu', () => {
  const result = run();
  assert.equal(result.changed, true);
  assert.equal(result.aStatus, 'Selesai');
  assert.equal(result.aLogCount, 2);
  assert.equal(result.aKeptOld, 'Teknisi');
  assert.deepEqual(result.aEntry, {
    from: 'Proses',
    to: 'Selesai',
    at: '2026-12-10T09:30:00+08:00',
    byUserId: 'U9',
    byUserName: 'Kasir',
    reason: '[SYSTEM_SYNC] Pembayaran faktur INV-1',
  });
  assert.equal(result.aUpdatedAt, true);
});

test('status yang sama atau WO yang tidak ada tidak mengubah apa pun', () => {
  const result = run();
  assert.equal(result.sameStatus, false);
  assert.equal(result.sameLogStillNull, true);
  assert.equal(result.missing, false);
});

test('log lama yang rusak diperlakukan kosong dan status tujuan tidak dikenal ditolak', () => {
  const result = run();
  assert.equal(result.brokenLogChanged, true);
  assert.equal(result.brokenLogCount, 1);
  assert.equal(result.invalidRejected, true);
  assert.deepEqual(result.pureActorDefault, ['-', 'System']);
});

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('pembayaran tidak lagi memaksa status Selesai tanpa catatan', () => {
  const payments = source('api/endpoints/customer-payments.php');
  assert.match(payments, /require_once __DIR__ \. '\/\.\.\/work-order-status\.php'|require_once __DIR__\.'\/\.\.\/work-order-status\.php'/);
  assert.doesNotMatch(payments, /UPDATE work_orders SET status='Selesai'/);
  assert.match(payments, /function recalculateCustomerInvoice\(PDO \$pdo, string \$invoiceId, array \$user\)/);
  assert.match(payments, /transitionWorkOrderStatus\(/);
  const calls = payments.match(/recalculateCustomerInvoice\(\$pdo,[^;]*?,\$user\)/g) || [];
  assert.equal(calls.length, 4);
});

test('hapus faktur mencatat status WO yang dikembalikan ke Selesai sebelum melepas relasi', () => {
  const invoices = source('api/endpoints/sales-invoices.php');
  assert.match(invoices, /require_once __DIR__\s*\.\s*'\/\.\.\/work-order-status\.php'/);
  const transition = invoices.indexOf("transitionWorkOrderStatus($pdo, $linkedWoId, 'Selesai'");
  const unlink = invoices.indexOf("UPDATE work_orders SET status='Selesai', invoice_id=NULL");
  assert.ok(transition > 0 && unlink > transition);
});

test('WO impor historis lahir dengan status_log', () => {
  const historical = source('api/endpoints/historical-entries.php');
  assert.match(historical, /require_once __DIR__\s*\.\s*'\/\.\.\/work-order-status\.php'/);
  assert.match(historical, /INSERT INTO work_orders\([^)]*status_log[^)]*\)/);
  assert.match(historical, /appendWorkOrderStatusLog\(/);
});
