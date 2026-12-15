import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const run = () => JSON.parse(execFileSync(process.env.PHP_BINARY || 'php', [fileURLToPath(new URL('./fixtures/group-members.php', import.meta.url))], { encoding: 'utf8' }));

test('pengguna cabang: cabang utama pengguna dan Owner tidak bisa dicabut', () => {
  const result = run();
  assert.deepEqual(result.access, ['HOME', 'OUT', 'OWN']);
  assert.equal(Number(result.otherBranch), 2);
});

test('memasukkan pengguna ke grup memindahkan role-nya, Owner tidak disentuh', () => {
  assert.deepEqual(run().roles, { HOME: '3', IN: '3', OUT: '7', OWN: '1' });
});

test('gudang cabang baru bernama sama dengan cabang; BR-001 cabang utama', () => {
  const result = run();
  assert.equal(result.warehouseName, 'CABANG GOWA');
  assert.deepEqual(result.main, [true, false]);
});

test('API: anggota hanya diatur Owner, cabang utama tidak bisa dinonaktifkan, penanggung jawab tersimpan', () => {
  const roles = source('api/endpoints/roles.php');
  const branches = source('api/endpoints/branches.php');
  assert.match(roles, /assignRoleUsers\(/);
  assert.match(roles, /is_owner/);
  assert.match(branches, /setBranchUsers\(/);
  assert.equal((branches.match(/isMainBranch\(/g) || []).length, 2);
  assert.match(branches, /person_in_charge/);
  assert.match(source('api/endpoints/all-data.php'), /personInCharge/);
  assert.match(source('api/index.php'), /ensureBranchPersonSchema/);
  assert.match(source('api/branch-setup.php'), /CREATE TABLE IF NOT EXISTS app_settings/);
});

test('form Grup Akses bertab Umum dan Hak Akses; cabang punya penanggung jawab dan pilihan pengguna', () => {
  const editor = source('src/components/RoleEditor.tsx');
  for (const label of ['Umum', 'Hak Akses', 'Daftar Pengguna']) assert.ok(editor.includes(label), label);
  const page = source('src/pages/Branches.tsx');
  assert.match(page, /Penanggung jawab/);
  assert.match(page, /Semua pengguna/);
  assert.match(source('src/lib/roleMatrix.ts'), /name: 'Servis Order'/);
});
