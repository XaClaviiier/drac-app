import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Order Barang adalah pesanan internal; istilah Purchase Order tidak dipakai lagi di layar ini.
const files = ['src/components/Layout.tsx', 'src/pages/UsersAndRoles.tsx', 'src/pages/StockReorderReport.tsx', 'src/lib/purchaseRequestText.ts', 'src/lib/reorderRequestDraft.ts', 'api/endpoints/purchase-requests.php', 'api/purchase-request.php'];

test('internal orders are called Order Barang everywhere the user reads them', () => {
  for (const path of files) {
    const code = readFileSync(path, 'utf8').split(/\r?\n/).filter(line => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n');
    assert.doesNotMatch(code, /Purchase Order|Buat PO\b/, path);
    assert.doesNotMatch(code, /Permintaan (Barang|tidak|wajib|hanya|barang)|Daftar Permintaan|Detail Permintaan|Batalkan Permintaan/, path);
  }
  const layout = readFileSync('src/components/Layout.tsx', 'utf8');
  assert.match(layout, /\{ label: "Order Barang", path: "\/requests", icon: FilePlus2, perm: "request:view", tone: "green" \}/);
  assert.match(layout, /"\/requests": "Order Barang"/);
  assert.doesNotMatch(layout, /"Detail Order Barang"/, 'page title stays Order Barang on phones too');
  const roles = readFileSync('src/pages/UsersAndRoles.tsx', 'utf8');
  assert.match(roles, /'request:view': 'Lihat Order Barang'/);
  assert.match(roles, /'request:create': 'Buat Order Barang'/);
  assert.match(roles, /'request:edit': 'Edit dan Ajukan Order Barang'/);
  assert.match(roles, /'request:delete': 'Hapus Draf Order Barang'/);
  assert.doesNotMatch(roles, /permissions: \[[^\]]*'request:order'/, 'izin tandai dipesan/diterima tidak ditawarkan lagi');
});
