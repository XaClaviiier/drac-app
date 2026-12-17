import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const php = input => JSON.parse(execFileSync('php', ['tests/fixtures/schema-status.php', JSON.stringify(input)], { encoding: 'utf8' }));
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('status migrasi melaporkan kunci yang belum diterapkan dan kolom yang hilang', () => {
  const result = php({
    expected: ['m_v1', 'm_v2'],
    applied: ['m_v1'],
    tables: { sales_invoices: ['id', 'billing_treatment'] },
    columns: [['sales_invoices', 'billing_treatment'], ['sales_invoices', 'goodwill_reason'], ['missing_table', 'x']],
  });
  assert.equal(result.ok, false);
  assert.deepEqual(result.migrations.pending, ['m_v2']);
  assert.equal(result.migrations.applied, 1);
  assert.equal(result.migrations.expected, 2);
  assert.deepEqual(result.columns.map(c => [c.table, c.column, c.exists]), [
    ['sales_invoices', 'billing_treatment', true],
    ['sales_invoices', 'goodwill_reason', false],
    ['missing_table', 'x', false],
  ]);
});

test('status migrasi ok bila semua kunci dan kolom ada', () => {
  const result = php({
    expected: ['m_v1'],
    applied: ['m_v1'],
    tables: { sales_invoices: ['goodwill_reason'] },
    columns: [['sales_invoices', 'goodwill_reason']],
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.migrations.pending, []);
  assert.equal(result.migrations.lastAppliedAt, '2026-12-17 13:00:00');
});

test('nama tabel/kolom yang tidak aman ditolak, bukan disisipkan ke SQL', () => {
  const result = php({ expected: [], tables: { t: ['a'] }, columns: [['t; DROP TABLE t', 'a']] });
  assert.equal(result.columns[0].exists, false);
  assert.equal(result.ok, false);
});

test('endpoint schema-status hanya GET dan hanya Owner/Administrator', () => {
  const index = read('api/index.php');
  assert.match(index, /\$resource === 'schema-status' && !authenticatedUserIsOwnerOrAdministrator\(\$pdo, \$requestUser\)/);
  assert.match(index, /case 'schema-status':\s*require 'endpoints\/schema-status\.php';/);
  const endpoint = read('api/endpoints/schema-status.php');
  assert.match(endpoint, /\$method !== 'GET'/);
  assert.match(endpoint, /'sales_invoices', 'goodwill_reason'/);
  // Kunci dikumpulkan saat bootstrap berjalan, jadi daftar tidak perlu disalin manual.
  assert.match(read('api/helpers.php'), /\$GLOBALS\['drac_api_bootstrap_keys'\]\[\$version\] = true;/);
});
