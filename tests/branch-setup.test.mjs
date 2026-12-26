import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const run = () => JSON.parse(execFileSync(process.env.PHP_BINARY || 'php', [fileURLToPath(new URL('./fixtures/branch-setup.php', import.meta.url))], { encoding: 'utf8' }));

test('kode dokumen cabang: satu huruf, unik, tidak bentrok dengan penerimaan lama', () => {
  const result = run();
  assert.equal(result.normalized, 'G');
  assert.equal(result.keepOwn, 'C');
  assert.equal(result.unchanged, 'saved');
  assert.deepEqual(result.rejected, [true, true, true, true, true]);
  assert.deepEqual(result.letters, ['P', 'G', 'X']);
});

test('cabang baru mendapat gudang, kas, pemetaan, akses Owner dan kode dokumen', () => {
  const result = run();
  assert.deepEqual(result.warehouse, [{ id: 'WH-700000000000', code: 'GD-CBG-004', branch_id: '1700000000000', is_default: 1, is_active: 1 }]);
  assert.deepEqual(result.cash, [{ code: 'KAS-CBG-004', account_type: 'cash', ledger_account_id: 'COA-KAS' }]);
  assert.deepEqual(result.validated, ['COA-KAS']);
  assert.deepEqual(result.mapping, { cash_account_id: 'CASH-1700000000000', bank_account_id: null, receivable_coa_id: 'AR', inventory_usage_coa_id: 'USE' });
  assert.deepEqual(result.access, ['OWN']);
  assert.equal(result.codes['1700000000000'], 'G');
  assert.equal(result.codes['BR-001'], 'D');
  assert.equal(result.hasCompany, true);
});

test('akun per cabang: pilihan pengguna, lalu default global, lalu cabang utama BR-001', () => {
  const result = run();
  assert.deepEqual(result.second, {
    inventory_usage_coa_id: 'USE-B2', cogs_coa_id: 'COGS-GLOBAL', stock_variance_coa_id: 'VAR',
    salary_expense_coa_id: 'SAL-B2', operating_expense_coa_id: null, receivable_coa_id: 'AR',
  });
  assert.deepEqual(result.checkedCoa, ['inventoryUsageCoaId=USE-B2', 'salaryExpenseCoaId=SAL-B2']);
});

test('nilai akun cabang mengalahkan default global saat transaksi, akun bersama tidak', () => {
  const helpers = source('api/helpers.php');
  assert.match(helpers, /foreach \(BRANCH_COA_FIELDS as \$key => \$field\)/);
  assert.match(source('api/endpoints/branch-account-settings.php'), /assertBranchCoaAccount\(/);
  assert.match(source('api/endpoints/branches.php'), /accountMapping/);
});

test('API cabang menyiapkan kelengkapan dalam transaksi, Preferensi tidak menimpa kode dokumen', () => {
  const endpoint = source('api/endpoints/branches.php');
  assert.match(endpoint, /provisionBranch\(/);
  assert.equal((endpoint.match(/saveBranchDocumentCode\(/g) || []).length, 2);
  assert.match(source('api/endpoints/settings.php'), /\$settings\['branchDocumentCodes'\] = \$storedSettings\['branchDocumentCodes'\]/);
  assert.match(source('api/helpers.php'), /goodsReceiptBranchLetter\(/);
});

test('semua pengaturan cabang ada di satu halaman Cabang', () => {
  const page = source('src/pages/Branches.tsx');
  for (const label of ['Umum', 'Dokumen', 'Kas & Akun', 'Gudang', 'Pengguna']) assert.ok(page.includes(`'${label}'`), label);
  assert.match(page, /BranchCashMappingSettings/);
  assert.match(source('src/App.tsx'), /path="branches"/);
  assert.match(source('src/components/Layout.tsx'), /path: "\/branches"/);
  assert.doesNotMatch(source('src/pages/UsersAndRoles.tsx'), /Cabang Baru/);
  const settings = source('src/pages/SettingsPage.tsx');
  assert.doesNotMatch(settings, /Kode dokumen per cabang/);
  assert.doesNotMatch(settings, /BranchCashMappingSettings/);
});

test('akun cabang HPP/selisih/penyesuaian boleh kosong bila default global ada', () => {
  const ui = source('src/components/BranchCashMappingSettings.tsx');
  assert.equal((ui.match(/followsDefault: true/g) || []).length, 3);
  assert.match(ui, /data\.settings\.defaultAccounts\?\.\[row\.key\]/);
  assert.match(ui, /!draft\[row\.key\] && !defaultFor\(row\)/);
  assert.match(ui, /Ikuti default/);
});
