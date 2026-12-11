import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(path, 'utf8');

test('Order Barang is a tabbed module: list, new, and view routes, legacy links redirect', () => {
  const app = read('src/App.tsx');
  assert.match(app, /<Route path="requests" element=\{protectedPage\('request:view', <OrderBarangWorkspace \/>\)\}>/);
  assert.match(app, /<Route index element=\{null\} \/>/);
  assert.match(app, /<Route path="new" element=\{protectedPage\('request:create', <OrderBarangEditor mode="new" \/>\)\} \/>/);
  assert.match(app, /<Route path="view\/:id" element=\{<OrderBarangEditor mode="view" \/>\} \/>/);
  assert.match(app, /<Route path="requests\/:id" element=\{protectedPage\('request:view', <LegacyOrderBarangRedirect \/>\)\} \/>/);
  assert.doesNotMatch(app, /PurchaseRequests\b/);
  assert.equal(existsSync('src/pages/PurchaseRequests.tsx'), false);
});

test('workspace keeps document tabs per user for the session', () => {
  const workspace = read('src/pages/OrderBarangWorkspace.tsx');
  assert.match(workspace, /label="Tab Order Barang"/);
  assert.match(workspace, /`order-barang-tabs:\$\{/);
  assert.match(workspace, /sessionStorage/);
  assert.match(workspace, /<OrderBarangList visible=\{isList\}/, 'list stays mounted');
  assert.match(workspace, /<Navigate to=\{`\/requests\/view\/\$\{encodeURIComponent\(id\)\}`\} replace \/>/);
});

test('list: + Baru needs one branch, rows open the order', () => {
  const list = read('src/pages/OrderBarangList.tsx');
  assert.match(list, /<InventoryListToolbar name="Order Barang"/);
  assert.match(list, /title="Order Barang Baru"/);
  assert.match(list, /hasPermission\('request:create'\)/);
  assert.ok(list.includes("'Pilih satu cabang di bagian atas sebelum membuat Order Barang.'"));
  assert.match(list, /navigate\('\/requests\/new'\)/);
  assert.match(list, /navigate\('\/requests\/view\/' \+ encodeURIComponent\(/);
  for (const label of ['No.', 'Tanggal', 'Diminta Oleh', 'Item', 'Status', 'Catatan']) assert.ok(list.includes(`>${label}<`), label);
  assert.match(list, /currentBranchId === 'ALL' && <th/, 'Cabang column only under Semua Cabang');
  assert.match(list, /purchaseRequestStatusLabels/);
});

test('the new-order page has its own window title', () => {
  const layout = read('src/components/Layout.tsx');
  assert.match(layout, /if \(location\.pathname === "\/requests\/new"\) return "Order Barang Baru";\s*if \(location\.pathname\.startsWith\("\/requests\/"\)\) return "Detail Order Barang";/);
});

test('new order editor lists short items, can show all, and saves from the standard rail', () => {
  const editor = read('src/pages/OrderBarangEditor.tsx');
  for (const text of ['<AccurateFormActionRail', "save('submitted')", 'RAIL_SAVE_DRAFT_LABEL', 'useReorderData(', 'includeAll', 'Tampilkan semua barang', 'orderedKeys(', "navigate('/requests/view/'", 'Pilih satu cabang di bagian atas untuk membuat Order Barang.', 'SearchableMultiSelect', 'Diminta Oleh', "api.create('purchase-requests'"]) {
    assert.ok(editor.includes(text), text);
  }
  assert.match(editor, /aria-pressed=\{includeAll\}/);
  assert.doesNotMatch(editor, /supplier|price/i);
  for (const label of ['Kode', 'Barang', 'Stok', 'Min Stok', 'Target', 'Terpakai/minggu', 'Sudah Dipesan', 'Jumlah Pesan', 'Satuan']) assert.ok(editor.includes(`>${label}<`), label);
});

test('typed quantities survive search, category and show-all changes', () => {
  const editor = read('src/pages/OrderBarangEditor.tsx');
  // Pilihan diambil dari semua barang (includeAll), bukan dari baris yang sedang difilter.
  assert.match(editor, /const pool = useMemo\(\(\) => buildReorderLines\(balanceRows, itemsById, \{ [^}]*includeAll: true/);
  assert.match(editor, /const selectedLines = pool\.filter\(line => ordered\.has\(line\.key\)\)/);
});
