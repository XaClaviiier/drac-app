import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Kontrak sumber: hak invoice:backdate wajib dicek di server, bukan hanya di tombol UI.
const endpoint = readFileSync(new URL('../api/endpoints/sales-invoices.php', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const between = (start, end) => {
  const from = endpoint.indexOf(start);
  assert.ok(from > -1, `penanda awal tidak ditemukan: ${start}`);
  const to = endpoint.indexOf(end, from);
  assert.ok(to > from, `penanda akhir tidak ditemukan: ${end}`);
  return endpoint.slice(from, to);
};

test('faktur dari WO bertanggal mundur butuh hak invoice:backdate sebelum disimpan', () => {
  const section = between("if ($id === 'from-work-order') {", 'INSERT INTO sales_invoices');
  assert.match(section, /if \(\$date < date\('Y-m-d'\)\) assertLockedInventoryPermission\(\$authorization, 'invoice:backdate'\);/);
});

test('faktur baru bertanggal mundur butuh hak invoice:backdate sebelum disimpan', () => {
  const section = between("$invoiceDate = (string)($d['date'] ?? date('Y-m-d'));\n            $billingTreatment", 'INSERT INTO sales_invoices (id, invoice_number, manual_receipt_number');
  assert.match(section, /if \(\$invoiceDate < date\('Y-m-d'\)\) assertLockedInventoryPermission\(\$authorization, 'invoice:backdate'\);/);
});

test('edit faktur hanya butuh hak invoice:backdate saat tanggal diubah ke tanggal mundur', () => {
  const section = between("case 'PUT':", '$oldDetails = $pdo->prepare(');
  assert.match(section, /if \(\$invoiceDate !== \(string\)\$current\['date'\] && \$invoiceDate < date\('Y-m-d'\)\) assertLockedInventoryPermission\(\$authorization, 'invoice:backdate'\);/);
});
