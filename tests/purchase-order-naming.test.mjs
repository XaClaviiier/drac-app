import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const files = ['src/components/Layout.tsx', 'src/pages/PurchaseRequests.tsx', 'src/pages/PurchaseRequestDetail.tsx', 'src/pages/UsersAndRoles.tsx', 'src/pages/StockReorderReport.tsx', 'api/endpoints/purchase-requests.php', 'api/purchase-request.php'];

test('purchase requests are shown as Purchase Order everywhere the user reads them', () => {
  for (const path of files) {
    // Komentar boleh memakai istilah lama; teks tampilan tidak.
    const code = readFileSync(path, 'utf8').split(/\r?\n/).filter(line => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n');
    assert.doesNotMatch(code, /Permintaan (Barang|tidak|wajib|hanya|barang)|Daftar Permintaan|Detail Permintaan|Batalkan Permintaan|memesan atau menandai permintaan/, path);
  }
  const layout = readFileSync('src/components/Layout.tsx', 'utf8');
  assert.match(layout, /\{ label: "Purchase Order", path: "\/requests", icon: FilePlus2, perm: "request:view", tone: "green" \}/);
  assert.match(layout, /"\/requests": "Purchase Order"/);
  assert.match(readFileSync('src/pages/UsersAndRoles.tsx', 'utf8'), /'request:create': 'Buat Purchase Order'/);
});
