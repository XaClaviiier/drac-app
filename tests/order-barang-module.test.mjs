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

test('the top workspace tab stays "Order Barang" on new and view pages', () => {
  const layout = read('src/components/Layout.tsx');
  assert.ok(layout.includes('path === "/receipts" ? "Penerimaan Barang" : path === "/requests" ? "Order Barang" : getPageTitle()'));
});

test('form header matches Terima Barang: Tanggal and a Keterangan note box in the right column', () => {
  const editor = read('src/pages/OrderBarangEditor.tsx');
  const css = read('src/pages/OrderBarang.css');
  assert.equal((editor.match(/className="order-barang-header-date"/g) || []).length, 2, 'Tanggal in right column, both forms');
  assert.equal((editor.match(/className="order-barang-header-notes"/g) || []).length, 2, 'Keterangan in right column, both forms');
  assert.equal((editor.match(/<textarea[^>]*className="receipt-notes-field"/g) || []).length, 2, 'yellow note box like Terima Barang');
  assert.equal((editor.match(/placeholder="Keterangan \(opsional\)"/g) || []).length, 2);
  assert.ok(!editor.includes('<span>Catatan</span>'), 'header label is Keterangan');
  assert.match(css, /\.order-barang-header-notes \{[^}]*grid-row:2 \/ span 2/);
});

test('new Order Barang is a blank form like Terima Barang, saved from the standard rail', () => {
  const editor = read('src/pages/OrderBarangEditor.tsx');
  for (const text of ['<AccurateFormActionRail', "save('submitted')", 'RAIL_SAVE_DRAFT_LABEL', '<OrderBarangLines', 'orderRequestItems(', "navigate('/requests/view/'", 'Pilih satu cabang di bagian atas untuk membuat Order Barang.', 'Diminta Oleh', "api.create('purchase-requests'"]) {
    assert.ok(editor.includes(text), text);
  }
  // Analisa stok kurang tinggal di halaman Stok Kurang.
  for (const gone of ['useReorderData(', 'Tampilkan semua barang', 'buildReorderLines', '>Min Stok<', '>Terpakai/minggu<']) assert.ok(!editor.includes(gone), gone);
  assert.doesNotMatch(editor, /supplier|price/i);
});

test('the item area searches stock items, lists Kode/Nama/Kuantitas/Satuan/Catatan, and edits a line in a dialog', () => {
  const lines = read('src/pages/OrderBarangLines.tsx');
  assert.ok(lines.includes('placeholder="Cari kode, nama, atau barcode..."'));
  assert.match(lines, /item\.type === 'Persediaan' && item\.isActive && item\.verificationStatus !== 'Merged'/);
  assert.ok(lines.includes('addOrderItem('));
  for (const label of ['Kode #', 'Nama Barang', 'Kuantitas', 'Satuan', 'Catatan']) assert.ok(lines.includes(`>${label}<`), label);
  assert.ok(lines.includes('role="dialog"') && lines.includes('Rincian Barang'));
  assert.ok(lines.includes('Stok saat ini'));
  assert.ok(lines.includes("'Hapus'") || lines.includes('>Hapus<'));
  assert.doesNotMatch(lines, /Barang belum ada/, 'Order Barang tidak membuat barang baru');
  assert.doesNotMatch(lines, /bg-\[#|text-\[#|border-\[#/, 'warna lewat kelas CSS, bukan hex di className');
});

test('a short-item hand-off from Stok Kurang fills the new form once, then clears the router state', () => {
  const editor = read('src/pages/OrderBarangEditor.tsx');
  assert.ok(editor.includes('fromShortage'));
  assert.match(editor, /handledShortage\.current === location\.key/);
  assert.match(editor, /navigate\(location\.pathname, \{ replace: true, state: null \}\)/);
  assert.ok(editor.includes('Dari Stok Kurang'));
});

test('list: a Stok Kurang button sits beside + for people who may open the report', () => {
  const list = read('src/pages/OrderBarangList.tsx');
  assert.match(list, /title="Dari Stok Kurang"/);
  assert.match(list, /navigate\('\/reports\/stock-reorder'\)/);
  assert.match(list, /hasPermission\('report:view'\) \|\| hasPermission\('report:inventory'\)/);
  assert.ok(list.indexOf('title="Order Barang Baru"') < list.indexOf('title="Dari Stok Kurang"'), 'tombol Stok Kurang tepat setelah +');
});

test('list toolbar: +, refresh and a blue Daftar Barang side by side; print and CSV on the right', () => {
  const list = read('src/pages/OrderBarangList.tsx');
  const actions = list.slice(list.indexOf('actions={<>'), list.indexOf('tools={<>'));
  const order = ['title="Order Barang Baru"', 'title="Perbarui daftar"', 'title="Dari Stok Kurang"'].map(text => actions.indexOf(text));
  assert.ok(order.every(index => index >= 0) && order[0] < order[1] && order[1] < order[2], '+, refresh, lalu Daftar Barang di kiri');
  assert.ok(actions.includes('<ShoppingCart size={18}/><span>Daftar Barang</span>'));
  const tools = list.slice(list.indexOf('tools={<>'));
  assert.ok(tools.includes('title="Cetak daftar Order Barang"') && tools.includes('<Printer'));
  assert.ok(tools.includes('title="Unduh CSV"') && tools.includes('<Download'));
  assert.ok(list.includes('downloadReportCsv('));
  assert.ok(list.includes('escapeHtml('), 'teks dicetak lewat HTML yang di-escape');
  // Tombol di kiri toolbar otomatis biru (.stock-movement-action-left .stock-movement-tool-button).
  assert.match(read('src/pages/OrderBarang.css'), /\.order-barang-tool-label \{[^}]*width:auto/);
});

test('list filters like other modules: date from-to beside Filter, status and requester in the panel', () => {
  const list = read('src/pages/OrderBarangList.tsx');
  assert.ok(list.includes('const period = useInventoryPeriod();'));
  assert.ok(list.includes('<InventoryListToolbar name="Order Barang" {...period}'));
  assert.ok(list.includes('matchesInventoryPeriod(request.requestedAt.slice(0, 10), period.from, period.to)'));
  assert.ok(list.includes('aria-label="Diminta Oleh"'));
  assert.ok(list.includes('aria-label="Status Order Barang"'));
  assert.ok(list.includes('filterCount={[status, requester, period.from].filter(Boolean).length}'));
  assert.ok(list.includes("period.onFrom('')"), 'Hapus filter juga mengosongkan tanggal');
});

test('viewing an order shows requested, received and remaining per line, and its receipts', () => {
  const editor = read('src/pages/OrderBarangEditor.tsx') + read('src/pages/OrderBarangLines.tsx');
  assert.match(editor, /<OrderBarangLines[^>]*showProgress/);
  for (const text of ['>Diminta<', '>Diterima<', '>Sisa<', 'remainingQuantity', 'Belum ada penerimaan.', '/receipts/view/', "api.get<PurchaseRequest>('purchase-requests/' + encodeURIComponent(id))", 'rememberDocument(']) {
    assert.ok(editor.includes(text), text);
  }
  assert.equal(existsSync('src/pages/PurchaseRequestDetail.tsx'), false);
});

test('view rail: save/submit a draft, print, receive, cancel with confirmation, delete only drafts', () => {
  const editor = read('src/pages/OrderBarangEditor.tsx');
  assert.ok(editor.includes("label: 'Ajukan'"));
  assert.ok(editor.includes("label: 'Terima Barang'"));
  assert.ok(editor.includes("label: 'Batalkan Order'"));
  assert.ok(editor.includes("label: 'Salin teks'"));
  assert.match(editor, /askAccurateConfirmation\(\{ title: 'Batalkan Order Barang',[^\n]*confirmLabel: 'Batalkan Order', destructive: true \}\)/);
  assert.match(editor, /availableTransitions\(order\.status\)/);
  assert.match(editor, /window\.print\(\)/);
  // Hapus selalu tampil di rail seperti modul lain; hanya aktif untuk draf.
  assert.ok(editor.includes("const deletable = order.status === 'draft' && hasPermission('request:delete');"));
  assert.ok(editor.includes("remove={{ title: deletable ? 'Hapus draf' : 'Hapus hanya untuk draf. Gunakan Batalkan Order.', disabled: busy || !deletable, onClick: () => void remove() }}"));
  assert.ok(editor.includes("remove={{ disabled: true, title: 'Hapus tersedia setelah data disimpan' }}"), 'form baru juga menampilkan Hapus');
  assert.match(editor, /api\.remove\('purchase-requests', order\.id\)/);
  assert.doesNotMatch(editor, /Tandai (Diterima|Dipesan)/);
});

test('switching between order tabs remounts the view so one order never shows under another', () => {
  const editor = read('src/pages/OrderBarangEditor.tsx');
  assert.match(editor, /if \(mode === 'view'\) return <OrderBarangView key=\{id\}\/>;/);
});

test('a partially received order can be closed with a required note naming the short items', () => {
  const endpoint = read('api/endpoints/purchase-requests.php');
  assert.ok(endpoint.includes("in_array($newStatus, ['submitted', 'cancelled', 'closed'], true)"));
  assert.ok(endpoint.includes("closePurchaseRequest($pdo, (string)$id, (string)($input['note'] ?? ''))"));
  const editor = read('src/pages/OrderBarangEditor.tsx');
  assert.ok(editor.includes("availableTransitions(order.status).includes('closed')"));
  assert.ok(editor.includes('askAccurateText('));
  assert.ok(editor.includes("{ status: 'closed', note }"));
  assert.ok(editor.includes("label: 'Tutup Order'"));
  assert.ok(editor.includes('order-barang-closed'));
  assert.ok(editor.includes('order.closeNote'));
  const types = read('src/types/index.ts');
  assert.match(types, /export type PurchaseRequestStatus = [^;]*'closed'/);
  assert.ok(types.includes('closeNote?: string | null;'));
  assert.ok(read('src/pages/OrderBarangList.tsx').includes("['closed', 'Ditutup']"));
  assert.ok(read('src/pages/OrderBarang.css').includes('.order-barang-status--closed {'));
});

test('Order Barang date is picked like Terima Barang: calendar on new forms and drafts, no future dates', () => {
  const editor = read('src/pages/OrderBarangEditor.tsx');
  assert.ok(editor.includes("import IndonesianDateInput from '../components/IndonesianDateInput';"));
  assert.equal((editor.match(/<IndonesianDateInput required ariaLabel="Tanggal Order Barang"[^>]*max=\{localDateKey\(\)\}/g) || []).length, 2, 'new form and draft view');
  assert.ok(editor.includes("{ branchId: currentBranchId, requestedById, requestedAt: date, notes, items: built.items, status }"));
  assert.ok(editor.includes("{ notes, requestedAt: date, items: built.items }"));
  assert.ok(editor.includes("date !== order.requestedAt.slice(0, 10)"), 'changed date counts as unsaved');
  assert.ok(editor.includes('<input readOnly value={dateLabel(order.requestedAt.slice(0, 10))}/>'), 'submitted orders keep a read-only date');
});
