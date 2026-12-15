import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const layout = fs.readFileSync(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
const itemsPage = fs.readFileSync(new URL('../src/pages/ItemsAndServices.tsx', import.meta.url), 'utf8');
const inventoryReport = fs.readFileSync(new URL('../src/pages/InventoryReport.tsx', import.meta.url), 'utf8');
const reports = fs.readFileSync(new URL('../src/pages/ReportsIndex.tsx', import.meta.url), 'utf8');
const dashboard = fs.readFileSync(new URL('../src/pages/Dashboard.tsx', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const stockOpname = fs.readFileSync(new URL('../src/pages/StockCountSheetReport.tsx', import.meta.url), 'utf8');

const sectionBetween = (source, start, end) => {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(from, -1, `Bagian awal tidak ditemukan: ${start}`);
  assert.notEqual(to, -1, `Bagian akhir tidak ditemukan: ${end}`);
  return source.slice(from, to);
};

test('menu Persediaan memakai grid kotak enam kolom model Accurate', () => {
  assert.match(layout, /const isAccurateInventoryMenu = group\.id === "inventory"/);
  assert.match(layout, /const usesAccurateTileMenu = isAccurateInventoryMenu \|\| isAccurateServiceMenu \|\| isAccurateLedgerMenu/);
  assert.match(layout, /data-menu-model=\{usesAccurateTileMenu \? "accurate" : "standard"\}/);
  assert.match(layout, /isAccurateInventoryMenu\s*\? "w-\[min\(828px,calc\(100vw-18rem\)\)\]"/);
  assert.match(layout, /isAccurateInventoryMenu\s*\? "grid-cols-\[repeat\(auto-fit,120px\)\] gap-2\.5"/);
  assert.match(layout, /usesAccurateTileMenu\s*\? "h-\[120px\] w-\[120px\] gap-1\.5 rounded-md px-2 py-2"/);
  assert.match(layout, /usesAccurateTileMenu \? "h-12 w-12 stroke-\[1\.7\]"/);
  assert.match(layout, /usesAccurateTileMenu\s*\? "text-sm font-normal leading-tight text-gray-700"/);
});

test('menu Persediaan berisi transaksi dan master; laporan berada di Daftar Laporan', () => {
  const inventory = sectionBetween(layout, 'id: "inventory"', 'id: "reports"');
  for (const label of ['Penerimaan Barang', 'Transfer Antar Gudang', 'Penyesuaian Stok', 'Stok Opname', 'Order Barang']) {
    assert.match(inventory, new RegExp(`label: "${label}"[\\s\\S]*?tone: "green"`), label);
  }
  assert.match(inventory, /label: "Barang & Jasa"[\s\S]*?tone: "blue"/);
  // Menu dipangkas: master dibuka dari Barang & Jasa dan Pengaturan, analisa dari Daftar Laporan.
  for (const label of ['Gudang', 'Kategori Barang', 'Merek Barang', 'Stok Kurang / Perlu Dipesan', 'Mutasi Barang']) {
    assert.ok(!inventory.includes(`label: "${label}"`), label);
  }
  for (const label of ['Stok Kurang / Perlu Dipesan', 'Mutasi Barang']) {
    assert.ok(reports.includes(`label: '${label}'`), label);
  }
  assert.match(layout, /label: "Gudang",\s*path: "\/warehouses",\s*icon: Warehouse,\s*perm: "item:view"/);
  assert.match(layout, /perms: \["report:inventory", "report:stock_movements"\]/);
  for (const label of ['Stok per Gudang', 'Kartu Stok', 'Stok Kosong / Minus']) {
    assert.ok(!inventory.includes(`label: "${label}"`), label);
    assert.ok(reports.includes(`label: '${label}'`), label);
  }
  assert.match(layout, /const accurateInventoryTones:[\s\S]*?green:[\s\S]*?border-\[#58cd42\] bg-\[#e1fadd\][\s\S]*?blue:[\s\S]*?border-\[#43a3ea\] bg-\[#dceeff\][\s\S]*?purple:[\s\S]*?border-\[#b557ed\] bg-\[#f4e6ff\]/);
});

test('ikon Persediaan profesional tetap mengikuti route dan permission yang ada', () => {
  const inventory = sectionBetween(layout, 'id: "inventory"', 'id: "reports"');
  for (const icon of ['PackagePlus', 'PackageMinus', 'SlidersHorizontal', 'ArrowLeftRight', 'ClipboardCheck', 'FilePlus2', 'PackageSearch']) {
    assert.match(layout, new RegExp(`\\b${icon}\\b`), icon);
  }
  const routesAndPermissions = [
    ['Penerimaan Barang', '/receipts', 'receipt:view'],
    ['Transfer Antar Gudang', '/warehouse-transfers', 'item:view'],
    ['Penyesuaian Stok', '/opening-stock', 'item:edit'],
    ['Stok Opname', '/reports/stock-count-sheet', 'stock_opname:view'],
    ['Barang & Jasa', '/items', 'item:view'],
  ];
  for (const [label, path, permission] of routesAndPermissions) {
    const escapedPath = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(
      inventory,
      new RegExp(`label: "${label}",\\s*path: "${escapedPath}",[\\s\\S]*?perm: "${permission}"`),
      `${label} -> ${path} (${permission})`,
    );
  }
  assert.match(inventory, /label: "Order Barang", path: "\/requests", icon: FilePlus2, perm: "request:view", tone: "green"/);
  assert.match(layout, /const items = group\.items\.filter\(canAccessDesktopItem\)/);
  assert.match(layout, /disabled=\{!available\}/);
});

test('deep-link laporan stok menggunakan halaman laporan tanpa mengubah Barang & Jasa', () => {
  assert.match(itemsPage, /searchParams\.get\('mode'\) === 'stock-card'/);
  assert.match(itemsPage, /setItemFormTab\(item && stockCardMode \? 'movement' : 'general'\)/);
  assert.match(inventoryReport, /useSearchParams\(\)/);
  assert.match(inventoryReport, /matchesStockAvailability/);
  assert.match(inventoryReport, /inventory-reports\/balances/);
  assert.match(app, /reports\/stock-card" element=\{protectedAnyPage\(\['report:view', 'report:stock_card'\]/);
  assert.match(dashboard, /to="\/reports\/inventory\?availability=ATTENTION"/);
  assert.doesNotMatch(dashboard, /to="\/inventory-report"/);
});

test('route menu dan seluruh aksi Stok Opname mengikuti permission granular authoritative', () => {
  assert.match(app,/reports\/stock-count-sheet" element=\{protectedPage\('stock_opname:view'/);
  assert.match(layout,/label: "Stok Opname"[\s\S]*?perm: "stock_opname:view"/);
  for(const [flag,permission] of [['canCreate','create'],['canCount','count'],['canPost','post'],['canDelete','delete']]){
    assert.match(stockOpname,new RegExp(`const ${flag}=hasPermission\\('stock_opname:${permission}'\\)`));
  }
  assert.match(stockOpname,/if\(!canCreate\)return/);
  assert.match(stockOpname,/if\(type==='post-result'\?!canPost:!canCount\)return/);
  assert.match(stockOpname,/if\(!canDelete\)return/);
  assert.match(stockOpname,/canCreate&&<button[^>]*>[\s\S]*?Perintah Baru/);
  assert.match(stockOpname,/canCount&&selected\.status==='Menunggu Eksekusi'/);
  assert.match(stockOpname,/canDelete&&selected\.status==='Menunggu Eksekusi'/);
});
