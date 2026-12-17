import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { loadComponent } from './helpers/render-component.mjs';

const load = name => loadComponent('src/lib/roleMatrix.ts', name);
const [templates, viewOnlyPermissions] = await Promise.all(['ROLE_TEMPLATES', 'viewOnlyPermissions'].map(load));
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const types = read('src/types/index.ts');
const union = types.slice(types.indexOf('export type Permission ='), types.indexOf(';', types.indexOf('export type Permission =')));
const known = new Set([...union.matchAll(/'([a-z_:]+)'/g)].map(match => match[1]));
const byName = Object.fromEntries(templates.map(template => [template.name, template.permissions]));

test('nama template berurutan dan lengkap', () => {
  assert.deepEqual(templates.map(template => template.name), ['Kasir', 'Teknisi', 'Admin Cabang', 'Gudang', 'Keuangan', 'Supervisor']);
});

test('semua izin template adalah anggota union Permission', () => {
  assert.ok(known.size > 50, 'union gagal dibaca');
  for (const template of templates) for (const permission of template.permissions) assert.ok(known.has(permission), `${template.name}: ${permission}`);
});

test('template tidak memuat izin pemasok, kuasa pengelolaan, atau hapus', () => {
  for (const template of templates) for (const permission of template.permissions) {
    assert.doesNotMatch(permission, /^(user|role|branch|settings|supplier):|^receipt:supplier$|^stock_adjustment:hpp$|^all_branches$|:delete$/, `${template.name}: ${permission}`);
  }
});

test('Buat/Ubah selalu disertai Lihat modulnya dan tidak ada duplikat', () => {
  for (const template of templates) {
    assert.equal(new Set(template.permissions).size, template.permissions.length, `${template.name}: duplikat`);
    for (const permission of template.permissions) {
      const [module, action] = permission.split(':');
      if (action === 'create' || action === 'edit') assert.ok(template.permissions.includes(`${module}:view`), `${template.name}: ${permission} tanpa ${module}:view`);
    }
  }
});

test('isi preset baru sesuai perannya', () => {
  for (const permission of ['item:view', 'item:edit', 'receipt:create', 'stock_opname:count', 'report:stock_card']) assert.ok(byName.Gudang.includes(permission), `Gudang ${permission}`);
  for (const permission of ['invoice:create', 'wo:create', 'item:edit']) assert.ok(!byName.Keuangan.includes(permission), `Keuangan tidak boleh ${permission}`);
  for (const permission of ['payment:create', 'purchase:pay', 'report:financial']) assert.ok(byName.Keuangan.includes(permission), `Keuangan ${permission}`);
  for (const permission of byName['Admin Cabang']) assert.ok(byName.Supervisor.includes(permission), `Supervisor mencakup Admin Cabang: ${permission}`);
  for (const permission of ['stock_opname:post', 'item_usage:post', 'request:order']) assert.ok(byName.Supervisor.includes(permission), `Supervisor ${permission}`);
});

test('Hanya lihat menyisakan Lihat, laporan, dan cakupan cabang; urutan terjaga', () => {
  const input = ['wo:view', 'wo:edit', 'wo:create', 'report:sales', 'all_branches', 'cash:deposit', 'user:view', 'dashboard:view', 'invoice:backdate', 'purchase:pay'];
  assert.deepEqual(viewOnlyPermissions(input), ['wo:view', 'report:sales', 'all_branches', 'user:view', 'dashboard:view']);
  assert.deepEqual(viewOnlyPermissions([]), []);
});

test('editor role memakai Hanya lihat', () => {
  const editor = read('src/components/RoleEditor.tsx');
  assert.match(editor, /viewOnlyPermissions/);
  assert.match(editor, /Hanya lihat/);
});
