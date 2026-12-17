import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { loadComponent } from './helpers/render-component.mjs';

const load = name => loadComponent('src/lib/roleMatrix.ts', name);
const [columnOf, togglePermission, forcedPermissions, templates] = await Promise.all(['permissionColumn', 'togglePermission', 'forcedRolePermissions', 'ROLE_TEMPLATES'].map(load));
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const wo = ['wo:view', 'wo:create', 'wo:edit', 'wo:delete', 'wo:backdate'];

test('kolom matriks ditentukan dari akhiran hak akses', () => {
  assert.deepEqual(wo.map(columnOf), ['view', 'create', 'edit', 'delete', 'other']);
  assert.equal(columnOf('all_branches'), 'other');
});

test('Buat menyalakan Lihat; mematikan Lihat mematikan seluruh modul', () => {
  assert.deepEqual(togglePermission(wo, [], 'wo:create'), ['wo:create', 'wo:view']);
  assert.deepEqual(togglePermission(wo, ['item:view', 'wo:view', 'wo:edit'], 'wo:view'), ['item:view']);
  assert.deepEqual(togglePermission(wo, ['wo:view', 'wo:edit'], 'wo:edit'), ['wo:view']);
});

test('hak bawaan Teknisi sama dengan yang dipaksa server', () => {
  const helpers = read('api/helpers.php');
  const block = helpers.slice(helpers.indexOf('function permissionsFromRoleRecord'), helpers.indexOf('return array_values(array_unique($permissions));', helpers.indexOf('function permissionsFromRoleRecord')));
  const server = [...block.slice(block.indexOf('array_merge')).matchAll(/'([a-z_]+:[a-z_]+)'/g)].map(match => match[1]);
  assert.deepEqual([...forcedPermissions('TKN', 'x')].sort(), server.sort());
  assert.deepEqual(forcedPermissions('X', 'Kepala Teknisi').length, server.length);
  assert.deepEqual(forcedPermissions('KSR', 'Kasir'), []);
});

test('template hanya memakai hak akses yang dikenal dan tidak memberi kuasa pengelolaan', () => {
  const page = read('src/pages/UsersAndRoles.tsx');
  assert.deepEqual(templates.map(item => item.name), ['Kasir', 'Teknisi', 'Admin Cabang', 'Gudang', 'Keuangan', 'Supervisor']);
  for (const template of templates) for (const permission of template.permissions) {
    assert.ok(page.includes(`'${permission}'`), permission);
    assert.doesNotMatch(permission, /^(user|role|branch|settings|supplier):|^all_branches$|:delete$/);
  }
});

test('editor role berupa halaman matriks dengan salin role dan jumlah pengguna', () => {
  const page = read('src/pages/UsersAndRoles.tsx');
  const editor = read('src/components/RoleEditor.tsx');
  for (const label of ['Lihat', 'Buat', 'Ubah', 'Hapus', 'Lainnya']) assert.ok(editor.includes(`'${label}'`), label);
  assert.match(page, /<RoleEditor/);
  assert.match(page, /title="Salin role"/);
  assert.match(page, /pengguna/);
  assert.doesNotMatch(page, /ROLE MODAL/);
});
