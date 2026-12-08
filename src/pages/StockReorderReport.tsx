import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ClipboardList, Download, Printer, RefreshCw, Search, ShoppingCart } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/apiClient';
import { reportMoney, reportNumber } from '../lib/inventoryReports';
import { buildReorderLines, type BalanceRow } from '../lib/reorderReport';
import { buildRequestItems, selectionBranch } from '../lib/reorderRequestDraft';
import type { UsageRow } from '../lib/itemUsage';
import { ReportCard } from './InventoryReport';
import './InventoryReports.css';

type InventoryBalancesReport = {
  canViewCosts: boolean;
  warehouses: Array<{ id: string; name: string; branchId: string; branchName: string }>;
  rows: Array<BalanceRow & { inventoryValue?: number }>;
};

export default function StockReorderReport() {
  const { currentBranchId, dataUpdatedAt, data, hasPermission } = useApp();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const warehouseId = params.get('warehouseId') || '';
  const [search, setSearch] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState<{ branchId: string; report: InventoryBalancesReport } | null>(null);
  const [usageRows, setUsageRows] = useState<UsageRow[]>([]);
  const [onOrder, setOnOrder] = useState<Record<string, number>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [supplierId, setSupplierId] = useState('');
  const [requestNotes, setRequestNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const canCreateRequest = hasPermission('request:create');
  const canSeeRequests = hasPermission('request:view');

  const report = loaded?.branchId === currentBranchId ? loaded.report : null;

  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setLoaded(null);
    const branch = encodeURIComponent(currentBranchId);
    void api.get<InventoryBalancesReport>(`inventory-reports/balances?branchId=${branch}`).then(response => {
      if (!active) return;
      if (response.success && response.data) setLoaded({ branchId: currentBranchId, report: response.data });
      else setError(response.message || 'Laporan stok kurang gagal dimuat.');
      setLoading(false);
    });
    // Pemakaian hanya pelengkap analisa; kegagalannya tidak boleh menghalangi laporan.
    void api.get<{ rows: UsageRow[] }>(`inventory-reports/usage?branchId=${branch}`).then(response => {
      if (active) setUsageRows(response.success && response.data ? response.data.rows || [] : []);
    });
    // Jumlah yang sudah dipesan (permintaan diajukan/dipesan) mencegah pesan ganda; juga pelengkap.
    if (canSeeRequests) void api.get<Record<string, number>>(`purchase-requests/open-quantities?branchId=${branch}`).then(response => {
      if (active) setOnOrder(response.success && response.data && !Array.isArray(response.data) ? response.data : {});
    }); else setOnOrder({});
    return () => { active = false; };
  }, [currentBranchId, dataUpdatedAt, refresh, canSeeRequests]);

  const itemsById = useMemo(() => new Map(data.items.map(item => [item.id, item])), [data.items]);
  const avgPerWeek = useMemo(() => Object.fromEntries(usageRows.map(row => [`${row.branchId}:${row.itemId}`, row.avgPerWeek])), [usageRows]);

  // Minimum berlaku per cabang (atau default global), jadi stok dijumlahkan per cabang.
  // Bila satu gudang dipilih, hanya stok gudang itu yang dibandingkan.
  const rows = useMemo(
    () => buildReorderLines(report?.rows || [], itemsById, { warehouseId, keyword: search, avgPerWeek, onOrder }),
    [report, warehouseId, search, itemsById, avgPerWeek, onOrder],
  );
  const selectedLines = rows.filter(row => selected.has(row.key));
  const selection = selectionBranch(selectedLines);
  const selectionHint = selection.ok ? '' : selection.reason === 'empty' ? 'Centang barang yang akan dipesan.' : 'Pilih barang dari satu cabang saja untuk satu permintaan.';
  const allVisibleSelected = rows.length > 0 && rows.every(row => selected.has(row.key));
  const suppliers = data.suppliers.filter(supplier => supplier.isActive);

  const toggleRow = (key: string) => setSelected(current => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const toggleAll = () => setSelected(allVisibleSelected ? new Set() : new Set(rows.map(row => row.key)));
  const openDialog = () => { setQuantities({}); setSupplierId(''); setRequestNotes(''); setDialogError(''); setDialogOpen(true); };

  const submitRequest = async () => {
    if (!selection.ok) return;
    const built = buildRequestItems(selectedLines, quantities);
    if (!built.ok) { setDialogError('Jumlah setiap barang harus bilangan bulat minimal 1.'); return; }
    setSaving(true); setDialogError('');
    const response = await api.create('purchase-requests', { branchId: selection.branchId, supplierId, notes: requestNotes, items: built.items });
    setSaving(false);
    if (response.success && response.data?.id) { setDialogOpen(false); setSelected(new Set()); navigate(`/requests/${encodeURIComponent(response.data.id)}`); }
    else setDialogError(response.message || 'Permintaan gagal dibuat.');
  };

  const canViewCosts = Boolean(report?.canViewCosts);
  const itemCount = new Set(rows.map(row => row.itemId)).size;
  const zeroStockCount = rows.filter(row => row.quantity <= 0).length;
  const orderValue = rows.reduce((total, row) => total + row.suggestedQty * (row.averageCost || itemsById.get(row.itemId)?.purchasePrice || 0), 0);

  const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
  const openReceipt = () => {
    if (currentBranchId === 'ALL') { window.alert('Pilih satu cabang di bagian atas sebelum membuat penerimaan. Semua Cabang hanya untuk melihat data.'); return; }
    navigate('/receipts/new');
  };

  const downloadCsv = () => {
    const headers = ['Kode', 'Barang', 'Cabang', 'Gudang', 'Stok Saat Ini', 'Stok Minimum', 'Target', 'Terpakai/Minggu', 'Saran Pesan', 'Satuan'];
    const csvRows = rows.map(row => [row.code, row.name, row.branchName, row.warehouseName, row.quantity, row.minStock, row.targetStock ?? '', row.avgPerWeek, row.suggestedQty, row.unit].map(csvCell));
    const content = [headers.map(csvCell).join(','), ...csvRows.map(r => r.join(','))].join('\n');
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'stok-kurang-perlu-dipesan.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return <div className="inventory-report app-fill-stack">
    <header className="inventory-report-header">
      <div><h1>Stok Kurang / Perlu Dipesan</h1><p>Barang dengan stok minimum terisi yang stoknya sudah mencapai atau di bawah minimum cabang dan perlu dipesan ke supplier</p></div>
      <div className="inventory-report-actions print:hidden">
        <Link className="inventory-report-button" to="/reports">Daftar Laporan</Link>
        <button onClick={() => setRefresh(value => value + 1)} disabled={loading} aria-label="Perbarui laporan"><RefreshCw size={17}/></button>
        <button onClick={() => window.print()} disabled={!rows.length}><Printer size={17}/>Cetak</button>
        <button onClick={downloadCsv} disabled={!rows.length}><Download size={17}/>CSV</button>
        {canCreateRequest && <button onClick={openDialog} disabled={!selection.ok} title={selectionHint || undefined} className="inventory-report-button bg-blue-700 text-white"><ClipboardList size={17}/>Buat Permintaan{selectedLines.length ? ` (${selectedLines.length})` : ''}</button>}
        <button onClick={openReceipt} className="inventory-report-button"><ShoppingCart size={17}/>Terima Barang</button>
      </div>
    </header>
    {error && <div role="alert" className="inventory-report-error">{error}</div>}
    <div className="inventory-report-summary">
      <ReportCard label="Barang Kritis" value={String(itemCount)} note="perlu perhatian / pemesanan"/>
      <ReportCard label="Stok Kosong (≤ 0)" value={String(zeroStockCount)} note="barang habis di gudang"/>
      {canViewCosts && <ReportCard label="Estimasi Nilai Pesanan" value={reportMoney(orderValue)} note="saran pesan × HPP rata-rata"/>}
    </div>
    <div className="inventory-report-filters print:hidden">
      <label className="inventory-report-search"><Search size={17}/><input aria-label="Cari barang atau gudang" placeholder="Cari kode, nama barang, kategori, gudang…" value={search} onChange={event => setSearch(event.target.value)}/></label>
      <label>Gudang<select aria-label="Filter gudang" value={warehouseId} onChange={event => { const next = new URLSearchParams(params); if (event.target.value) next.set('warehouseId', event.target.value); else next.delete('warehouseId'); setParams(next, { replace: true }); }}><option value="">Semua Gudang</option>{report?.warehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.branchName} · {warehouse.name}</option>)}</select></label>
    </div>
    <div className="inventory-report-table app-table-scroll" aria-busy={loading}>
      <table><thead><tr>{canCreateRequest && <th className="print:hidden"><input type="checkbox" aria-label="Pilih semua barang" checked={allVisibleSelected} onChange={toggleAll}/></th>}<th>Kode</th><th>Barang</th><th>Cabang</th><th>Gudang</th><th className="numeric">Stok</th><th className="numeric">Min Stok</th><th className="numeric">Target</th><th className="numeric">Terpakai/minggu</th><th className="numeric">Sudah Dipesan</th><th className="numeric">Saran Pesan</th><th>Satuan</th></tr></thead>
        <tbody>
          {rows.map(row => <tr key={row.key}>
            {canCreateRequest && <td className="print:hidden"><input type="checkbox" aria-label={`Pilih ${row.name} di ${row.branchName}`} checked={selected.has(row.key)} onChange={() => toggleRow(row.key)}/></td>}
            <td>{row.code}</td>
            <td><Link to={`/reports/stock-card?itemId=${encodeURIComponent(row.itemId)}${warehouseId ? `&warehouseId=${encodeURIComponent(warehouseId)}` : ''}`} title="Lihat kartu stok">{row.name}</Link></td>
            <td>{row.branchName}</td>
            <td>{row.warehouseName}</td>
            <td className={`numeric ${row.quantity <= 0 ? 'text-red-700 font-semibold' : 'text-amber-700 font-medium'}`}>{reportNumber(row.quantity)}</td>
            <td className="numeric text-slate-600">{reportNumber(row.minStock)}</td>
            <td className="numeric text-slate-600">{row.targetStock === null ? '—' : reportNumber(row.targetStock)}</td>
            <td className="numeric text-slate-600">{row.avgPerWeek > 0 ? reportNumber(row.avgPerWeek) : '—'}</td>
            <td className="numeric text-slate-600">{row.onOrder > 0 ? reportNumber(row.onOrder) : '—'}</td>
            <td className="numeric font-bold text-red-600">{row.suggestedQty > 0 ? reportNumber(row.suggestedQty) : '—'}</td>
            <td>{row.unit}</td>
          </tr>)}
        </tbody>
      </table>
      {!rows.length && <p className="inventory-report-empty">{loading ? 'Memuat laporan…' : error ? 'Laporan belum tersedia.' : 'Tidak ada barang yang stoknya mencapai minimum. Barang tanpa stok minimum tidak dipantau di laporan ini.'}</p>}
    </div>
    {dialogOpen && selection.ok && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 print:hidden" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="request-dialog-title" className="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-lg bg-white p-5 shadow-xl">
        <h2 id="request-dialog-title" className="text-lg font-semibold">Buat Permintaan Barang</h2>
        <p className="mb-3 text-sm text-slate-600">{selectedLines[0].branchName} · {selectedLines.length} barang. Jumlah bawaan adalah saran pesan; ubah bila perlu.</p>
        {dialogError && <div role="alert" className="mb-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{dialogError}</div>}
        <table className="mb-3 w-full text-sm"><thead><tr className="text-left"><th>Barang</th><th className="numeric">Stok</th><th className="numeric">Sudah Dipesan</th><th className="numeric">Jumlah</th><th>Satuan</th></tr></thead>
          <tbody>{selectedLines.map(row => <tr key={row.key}>
            <td>{row.code} · {row.name}</td>
            <td className="numeric">{reportNumber(row.quantity)}</td>
            <td className="numeric">{row.onOrder > 0 ? reportNumber(row.onOrder) : '—'}</td>
            <td className="numeric"><input aria-label={`Jumlah ${row.name}`} type="number" min="1" step="1" value={quantities[row.key] ?? (row.suggestedQty > 0 ? String(row.suggestedQty) : '')} onChange={event => setQuantities(current => ({ ...current, [row.key]: event.target.value }))} className="h-8 w-24 rounded border border-slate-300 bg-white px-2 text-right tabular-nums"/></td>
            <td>{row.unit}</td>
          </tr>)}</tbody>
        </table>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm">Supplier (opsional)<select value={supplierId} onChange={event => setSupplierId(event.target.value)} className="mt-1 block h-9 w-full rounded border border-slate-300 bg-white px-2"><option value="">Belum ditentukan</option>{suppliers.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label>
          <label className="text-sm">Catatan<input value={requestNotes} maxLength={255} onChange={event => setRequestNotes(event.target.value)} className="mt-1 block h-9 w-full rounded border border-slate-300 bg-white px-3"/></label>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setDialogOpen(false)} disabled={saving} className="inventory-report-button">Batal</button>
          <button type="button" onClick={() => void submitRequest()} disabled={saving} className="inventory-report-button bg-blue-700 text-white">{saving ? 'Menyimpan…' : 'Simpan Draft'}</button>
        </div>
      </div>
    </div>}
  </div>;
}
