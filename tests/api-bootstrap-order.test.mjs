import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Kontrak sumber saja. Gate runtime-nya langkah CI "Reject corrupt persisted
// transfer quantities through the real API" yang memanggil router di database baru.
const router = readFileSync(new URL('../api/index.php', import.meta.url), 'utf8');

test('perbaikan akun kas berjalan setelah tabel jurnal dibuat di database baru', () => {
  // repairLegacyCashAccountDetails membaca journal_lines; di database baru tabel itu
  // baru ada setelah CREATE TABLE di router, jadi pemanggilannya harus menyusul.
  const repair = router.indexOf('ensureCashAccountDetails($pdo);');
  const journalLines = router.indexOf('CREATE TABLE IF NOT EXISTS journal_lines');
  const journalPostings = router.indexOf('CREATE TABLE IF NOT EXISTS journal_postings');
  const paymentLedger = router.indexOf("'api_support_20261013_customer_payment_ledger_v1'");
  assert.ok(repair > -1 && journalLines > -1 && journalPostings > -1 && paymentLedger > -1);
  assert.ok(repair > journalLines, 'ensureCashAccountDetails harus setelah CREATE TABLE journal_lines');
  assert.ok(repair > journalPostings, 'ensureCashAccountDetails harus setelah CREATE TABLE journal_postings');
  assert.ok(repair < paymentLedger, 'pemetaan akun kas harus beres sebelum migrasi ledger pembayaran pelanggan');
});

test('perbaikan jurnal opname lama berjalan setelah tabel jurnal dan helper-nya dimuat', () => {
  const repair = router.indexOf("'repair_20261211_simple_opname_journal_v1'");
  const helper = router.indexOf("require_once 'stock-opname-journal.php';");
  const journalPostings = router.indexOf('CREATE TABLE IF NOT EXISTS journal_postings');
  assert.ok(repair > -1 && helper > -1 && journalPostings > -1);
  assert.ok(helper < repair, 'helper jurnal opname harus dimuat sebelum perbaikan');
  assert.ok(repair > journalPostings, 'perbaikan jurnal opname harus setelah CREATE TABLE journal_postings');
});
