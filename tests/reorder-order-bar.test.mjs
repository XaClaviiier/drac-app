import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const page = readFileSync('src/pages/StockReorderReport.tsx', 'utf8');
const css = readFileSync('src/pages/InventoryReports.css', 'utf8');

test('reorder report uses the Order Kerja list toolbar and tool icons', () => {
  assert.match(page, /<InventoryListToolbar[\s\S]*name="Stok Kurang"/);
  assert.match(page, /title="Terima Barang"[^\n]*stock-movement-tool-button|stock-movement-tool-button[^\n]*title="Terima Barang"/);
  assert.match(page, /Hanya stok kosong/);
  assert.match(page, /Semua Kategori/);
  assert.match(page, /reorderCategoryOptions\(/);
  assert.match(page, /params\.getAll\('category'\)/);
  assert.match(page, /params\.get\('activity'\)/);
  assert.match(page, /Pernah terjual/);
  assert.match(page, /Terjual \{days\} hr/);
  assert.doesNotMatch(page, /inventory-report-actions/);
});

test('quantities are typed in the table and the dialog is gone', () => {
  assert.match(page, /aria-label=\{`Jumlah pesan \$\{row\.name\}`\}/);
  assert.match(page, /orderedKeys\(quantities\)/);
  assert.match(page, /saran \{/);
  assert.doesNotMatch(page, /role="dialog"/);
  assert.doesNotMatch(page, /navigate\(`\/requests\//);
});

test('the order bar creates a submitted Order Barang, offers draft, and opens its menu upward', () => {
  assert.match(page, /data-reorder-order-bar/);
  assert.match(page, /<AccurateActionRailButton[^>]*title="Buat Order Barang"[^>]*tone="primary"/);
  assert.doesNotMatch(page, /Buat PO\b/);
  assert.match(page, /Order Barang \{created\.number\}/);
  assert.match(page, /to=\{`\/requests\/view\/\$\{encodeURIComponent\(created\.id\)\}`\}/);
  assert.match(page, /onClick=\{\(\) => (void )?process\('submitted'\)\}/);
  assert.match(page, /label: 'Simpan Draf'[^}]*process\('draft'\)/);
  assert.match(page, /api\.create\('purchase-requests', \{[^}]*status/);
  assert.match(page, /if \(saving\) return/);
  assert.match(css, /\[data-reorder-order-bar\] \[role=menu\]\{[^}]*bottom:calc\(100% \+ 4px\)/);
});

test('the order bar works like Terima Barang: no prices, no supplier, records who asked', () => {
  assert.doesNotMatch(page, /reportMoney|Estimasi|Est\. /);
  assert.doesNotMatch(page, /Supplier/);
  assert.doesNotMatch(page, /Pesan ke Supplier/);
  assert.match(page, /Diminta Oleh/);
  assert.match(page, /requestedById/);
  assert.match(page, /api\.create\('purchase-requests', \{[^}]*requestedById/);
});

test('no checkboxes: typed quantities make the order, and a branch must be chosen first', () => {
  assert.doesNotMatch(page, /Pilih semua barang|toggleRow|toggleAll/);
  assert.match(page, /const branchChosen = currentBranchId !== 'ALL'/);
  assert.match(page, /disabled=\{!branchChosen\}/);
  assert.match(page, /Pilih satu cabang di bagian atas untuk mengisi jumlah pesan/);
  assert.match(page, /placeholder=\{row\.suggestedQty > 0 \? String\(row\.suggestedQty\) : ''\}/);
});

test('category filter is a searchable multi-select with blue removable chips, shown above the table', () => {
  const picker = readFileSync('src/components/SearchableMultiSelect.tsx', 'utf8');
  assert.match(picker, /role="combobox"/);
  assert.match(picker, /role="listbox"/);
  assert.match(picker, /aria-multiselectable/);
  assert.match(picker, /aria-label=\{`Cari \$\{label\.toLocaleLowerCase\('id-ID'\)\}`\}/);
  assert.match(picker, /aria-label=\{`Hapus \$\{label\} \$\{optionLabel\(entry\)\}`\}/);
  assert.match(picker, /useDismissOnOutside/);
  assert.match(picker, /aria-label=\{`Buka pilihan \$\{label\.toLocaleLowerCase\('id-ID'\)\}`\}[^\n]*\n[^\n]*setOpen[^\n]*\n\s*<Search /, 'kaca pembesar di ujung kanan membuka daftar');
  assert.doesNotMatch(picker, /ChevronDown/);
  assert.match(picker, /searchable-multi-chip/);
  assert.match(page, /<SearchableMultiSelect[^>]*label="Kategori"[^>]*allLabel="Semua Kategori"/);
  assert.match(page, /onChange=\{setCategories\}/);
  assert.match(page, /primaryFilters=\{<>\s*<SearchableMultiSelect/, 'kotak kategori sebaris dengan tombol Filter');
  assert.doesNotMatch(page, /reorder-category-row/, 'tanpa judul Kategori terpisah');
  assert.match(page, /categoryNames/);
  assert.doesNotMatch(page, /aria-label="Filter kategori"/, 'kategori tidak lagi tersembunyi di panel Filter');
  assert.match(readFileSync('src/components/SearchableMultiSelect.css', 'utf8'), /\.searchable-multi-chip\s*\{[^}]*background:#2563eb/);
});

test('order bar names the branch, splits units, and Cek Pesanan narrows the table to ordered rows', () => {
  assert.match(page, /Isi Order Barang/);
  assert.match(page, /orderUnitTotals\(selectedLines, quantities\)/);
  // Format pengguna: "2 Item (20)" = jenis barang dan total jumlah pesan; rincian per satuan di tooltip.
  assert.match(page, /<strong>\{summary\.count\}<\/strong> Item \(\{reportNumber\(summary\.totalQty\)\}\)/);
  assert.match(page, /title=\{unitTotals\.map\(/);
  assert.doesNotMatch(page, /reorder-order-units/);
  assert.doesNotMatch(page, /selectedUnit/, 'tidak lagi menjumlah satuan campuran sebagai "unit"');
  assert.match(page, /Cek Pesanan \(\$\{summary\.count\}\)/);
  assert.match(page, /Tampilkan Semua/);
  assert.match(page, /aria-pressed=\{reviewing\}/);
  // Baris yang dikosongkan saat cek tetap tampil sampai keluar mode cek, agar tidak hilang saat diketik ulang.
  assert.match(page, /const displayRows = reviewing \? rows\.filter\(row => reviewKeys\.has\(row\.key\)\) : rows;/);
  assert.match(page, /\{displayRows\.map\(row => \{/);
  assert.match(page, /const csvRows = displayRows\.map/);
  assert.match(page, /setReviewKeys\(null\)/);
  assert.match(css, /\.reorder-order-count\s*\{/);
});

test('report names the active branch and drops the warehouse column and filter (one branch, one warehouse)', () => {
  assert.match(page, /className="reorder-branch-label"/);
  assert.match(page, /currentBranchId === 'ALL' \? 'Semua Cabang' : data\.branches\.find\(branch => branch\.id === currentBranchId\)\?\.name/);
  assert.match(page, /const showBranch = currentBranchId === 'ALL';/);
  assert.doesNotMatch(page, /<th>Gudang<\/th>/);
  assert.doesNotMatch(page, /row\.warehouseName/);
  assert.doesNotMatch(page, /Filter gudang/);
  assert.doesNotMatch(page, /warehouseId/);
});

test('no screen header: branch sits at the toolbar right, counts and notices live in an always-visible footer', () => {
  // Judul hanya untuk cetak; di layar nama halaman sudah ada di tab.
  assert.match(page, /<header className="inventory-report-header reorder-print-header">/);
  assert.doesNotMatch(page, /to="\/reports">Daftar Laporan/);
  assert.match(page, /primaryFilters=\{<>[\s\S]*?<SearchableMultiSelect[\s\S]*?reorder-branch-label[\s\S]*?<\/>\}/);
  assert.doesNotMatch(page, /reorder-summary-strip/);
  // Footer selalu tampil: hitungan kiri, notice di dalamnya, aksi PO hanya untuk yang berhak.
  assert.match(page, /<div data-reorder-order-bar className="reorder-order-bar print:hidden">/);
  // Hitungan Kritis/Stok kosong di samping tombol muat ulang, bukan di footer.
  assert.match(page, /actions=\{<>[\s\S]*?Muat ulang laporan[\s\S]*?<span className="reorder-toolbar-counts">[\s\S]*?Kritis <b>\{itemCount\}<\/b>[\s\S]*?Stok kosong <b>\{zeroStockCount\}<\/b>[\s\S]*?<\/>\}/);
  assert.doesNotMatch(page, /reorder-footer-counts/);
  // Footer tidak menyembunyikan apa pun, juga di HP.
  assert.doesNotMatch(css, /:has\(\.reorder-order-summary\)/);
  assert.match(page, /reorder-footer-notice/);
  assert.match(page, /\{canCreateRequest && branchChosen && <>/);
  assert.match(page, /selectedLines\.length > 0 \?/);
});

test('Stok Kurang loads its data through the shared reorder hook', () => {
  const hook = readFileSync('src/hooks/useReorderData.ts', 'utf8');
  assert.match(page, /useReorderData\(currentBranchId, days, refresh\)/);
  assert.doesNotMatch(page, /inventory-reports\/balances/);
  for (const url of ['inventory-reports/balances', 'inventory-reports/usage', 'purchase-requests/open-quantities']) assert.ok(hook.includes(url), url);
});
