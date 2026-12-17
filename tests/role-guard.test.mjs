import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const run = () => JSON.parse(execFileSync(process.env.PHP_BINARY || 'php', [fileURLToPath(new URL('./fixtures/role-guard.php', import.meta.url))], { encoding: 'utf8' }));

test('pengguna bukan Owner tidak bisa menaikkan hak lewat role', () => {
  const result = run();
  assert.equal(result.ownerAnything, null);
  assert.equal(result.keepUnheld, null);
  assert.equal(result.createWithinOwn, null);
  for (const key of ['ownRole', 'grantUnheld', 'revokeUnheld', 'renameToAdmin', 'renameToTechnician', 'deleteAdmin', 'deleteUnheld']) {
    assert.equal(result[key], true, key);
  }
});

test('hak pembayaran hanya diwariskan sekali, tidak mengembalikan hak yang dicabut', () => {
  const result = run();
  assert.deepEqual(result.paymentFresh, { 3: ['invoice:view', 'invoice:create', 'payment:view', 'payment:create'], 1: ['payment:edit'] });
  assert.deepEqual(result.paymentAlreadySplit, []);
  const helpers = source('api/helpers.php');
  assert.match(helpers, /payment_permission_inherit_v1/);
});

test('API role memakai penjaga dan menolak menghapus role yang masih dipakai', () => {
  const endpoint = source('api/endpoints/roles.php');
  assert.equal((endpoint.match(/roleChangeError\(/g) || []).length, 1);
  for (const permission of ['role:create', 'role:edit', 'role:delete']) assert.ok(endpoint.includes(`'${permission}'`), permission);
  assert.match(endpoint, /SELECT COUNT\(\*\) FROM users WHERE role_id=\?/);
});

test('semua tab Preferensi bisa dibuka; backup dan pemeliharaan hanya Owner', () => {
  const page = source('src/pages/SettingsPage.tsx');
  const nav = page.match(/const navTabs[^=]*=\s*\[([^\]]*)\]/)?.[1] ?? '';
  for (const id of ['workflow', 'inventory', 'ai', 'guide', 'backup', 'maintenance']) assert.ok(nav.includes(`'${id}'`), id);
  assert.match(page, /currentUser\?\.isOwner \|\| !\['backup', ?'maintenance'\]\.includes\(id\)/);
});

test('user baru tidak otomatis mendapat role pertama', () => {
  const page = source('src/pages/UsersAndRoles.tsx');
  assert.doesNotMatch(page, /roleId: data\.roles\[0\]/);
  assert.match(page, /<option value="">Pilih role\.\.\.<\/option>/);
});
