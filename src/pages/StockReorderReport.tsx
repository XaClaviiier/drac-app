import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Download, Printer, RefreshCw, Search, ShoppingCart } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/apiClient';
import { itemMinimumStock } from '../lib/itemStock';
import { reportMoney, reportNumber } from '../lib/inventoryReports';
import { ReportCard } from './InventoryReport';
import './InventoryReports.css';

type InventoryBalancesReport = {
  canViewCosts: boolean;
  warehouses: Array<{ id: string; name: string; branchId: string; branchName: string }>;
  rows: Array<{
    itemId: string;
    code: string;
    name: string;
    categoryName: string;
    branchId: string;
    branchName: string;
    warehouseId: string;
    warehouseName: string;
    quantity: number;
    unit: string;
    averageCost?: number;
    inventoryValue?: number;
  }>;
};

export default function StockReorderReport() {
  const { currentBranchId, dataUpdatedAt, data } = useApp();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const warehouseId = params.get('warehouseId') || '';
  const [search, setSearch] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState<{ branchId: string; report: InventoryBalancesReport } | null>(null);

  const report = loaded?.branchId === currentBranchId ? loaded.report : null;

  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setLoaded(null);
    void api.get<InventoryBalancesReport>(`inventory-reports/balances?branchId=${encodeURIComponent(currentBranchId)}`).then(response => {
      if (!active) return;
      if (response.success && response.data) setLoaded({ branchId: currentBranchId, report: response.data });
      else setError(response.message || 'Laporan stok kurang gagal dimuat.');
      setLoading(false);
    });
    return () => { active = false; };
  }, [currentBranchId, dataUpdatedAt, refresh]);

  const itemsById = useMemo(() => new Map(data.items.map(item => [item.id, item])), [data.items]);

  // Minimum stok berlaku per barang, jadi stok dijumlahkan per cabang (semua gudang cabang itu).
  // Bila satu gudang dipilih, hanya stok gudang itu yang dibandingkan.
  const rows = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase('id-ID');
    const grouped = new Map<string, {
      key: string; itemId: string; code: string; name: string; categoryName: string; branchName: string; warehouseName: string;
      quantity: number; unit: string; averageCost?: number; minStock: number; shortage: number;
    }>();
    for (const row of report?.rows || []) {
      if (warehouseId && row.warehouseId !== warehouseId) continue;
      const key = `${row.branchId}:${row.itemId}`;
      const current = grouped.get(key);
      if (current) { current.quantity += row.quantity; continue; }
      const minStock = itemsById.has(row.itemId) ? itemMinimumStock(itemsById.get(row.itemId)!) : 0;
      grouped.set(key, {
        key, itemId: row.itemId, code: row.code, name: row.name, categoryName: row.categoryName, branchName: row.branchName,
        warehouseName: warehouseId ? row.warehouseName : 'Semua gudang', quantity: row.quantity, unit: row.unit,
        averageCost: row.averageCost, minStock, shortage: 0,
      });
    }
    return [...grouped.values()].filter(row => {
      // Hanya barang dengan stok minimum terisi yang dipantau.
      if (row.minStock <= 0 || row.quantity > row.minStock) return false;
      row.shortage = Math.max(0, row.minStock - row.quantity);
      return `${row.code} ${row.name} ${row.categoryName} ${row.branchName} ${row.warehouseName}`.toLocaleLowerCase('id-ID').includes(keyword);
    });
  }, [report, warehouseId, search, itemsById]);

  const canViewCosts = Boolean(report?.canViewCosts);
  const itemCount = new Set(rows.map(row => row.itemId)).size;
  const zeroStockCount = rows.filter(row => row.quantity <= 0).length;
  const shortageValue = rows.reduce((total, row) => total + row.shortage * (row.averageCost || itemsById.get(row.itemId)?.purchasePrice || 0), 0);

  const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
  const openReceipt = () => {
    if (currentBranchId === 'ALL') { window.alert('Pilih satu cabang di bagian atas sebelum membuat penerimaan. Semua Cabang hanya untuk melihat data.'); return; }
    navigate('/receipts/new');
  };

  const downloadCsv = () => {
    const headers = ['Kode', 'Barang', 'Cabang', 'Gudang', 'Stok Saat Ini', 'Stok Minimum', 'Kurang/Pesan', 'Satuan'];
    const csvRows = rows.map(row => [row.code, row.name, row.branchName, row.warehouseName, row.quantity, row.minStock, row.shortage, row.unit].map(csvCell));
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
      <div><h1>Stok Kurang / Perlu Dipesan</h1><p>Barang dengan stok minimum terisi yang stoknya sudah mencapai atau di bawah minimum dan perlu dipesan ke supplier</p></div>
      <div className="inventory-report-actions print:hidden">
        <Link className="inventory-report-button" to="/reports">Daftar Laporan</Link>
        <button onClick={() => setRefresh(value => value + 1)} disabled={loading} aria-label="Perbarui laporan"><RefreshCw size={17}/></button>
        <button onClick={() => window.print()} disabled={!rows.length}><Printer size={17}/>Cetak</button>
        <button onClick={downloadCsv} disabled={!rows.length}><Download size={17}/>CSV</button>
        <button onClick={openReceipt} className="inventory-report-button bg-blue-700 text-white"><ShoppingCart size={17}/>Terima Barang</button>
      </div>
    </header>
    {error && <div role="alert" className="inventory-report-error">{error}</div>}
    <div className="inventory-report-summary">
      <ReportCard label="Barang Kritis" value={String(itemCount)} note="perlu perhatian / pemesanan"/>
      <ReportCard label="Stok Kosong (≤ 0)" value={String(zeroStockCount)} note="barang habis di gudang"/>
      {canViewCosts && <ReportCard label="Estimasi Nilai Kekurangan" value={reportMoney(shortageValue)} note="berdasarkan HPP rata-rata"/>}
    </div>
    <div className="inventory-report-filters print:hidden">
      <label className="inventory-report-search"><Search size={17}/><input aria-label="Cari barang atau gudang" placeholder="Cari kode, nama barang, kategori, gudang…" value={search} onChange={event => setSearch(event.target.value)}/></label>
      <label>Gudang<select aria-label="Filter gudang" value={warehouseId} onChange={event => { const next = new URLSearchParams(params); if (event.target.value) next.set('warehouseId', event.target.value); else next.delete('warehouseId'); setParams(next, { replace: true }); }}><option value="">Semua Gudang</option>{report?.warehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.branchName} · {warehouse.name}</option>)}</select></label>
    </div>
    <div className="inventory-report-table app-table-scroll" aria-busy={loading}>
      <table><thead><tr><th>Kode</th><th>Barang</th><th>Cabang</th><th>Gudang</th><th className="numeric">Stok</th><th className="numeric">Min Stok</th><th className="numeric">Kurang (Pesan)</th><th>Satuan</th></tr></thead>
        <tbody>
          {rows.map(row => <tr key={row.key}>
            <td>{row.code}</td>
            <td><Link to={`/reports/stock-card?itemId=${encodeURIComponent(row.itemId)}${warehouseId ? `&warehouseId=${encodeURIComponent(warehouseId)}` : ''}`} title="Lihat kartu stok">{row.name}</Link></td>
            <td>{row.branchName}</td>
            <td>{row.warehouseName}</td>
            <td className={`numeric ${row.quantity <= 0 ? 'text-red-700 font-semibold' : 'text-amber-700 font-medium'}`}>{reportNumber(row.quantity)}</td>
            <td className="numeric text-slate-600">{reportNumber(row.minStock)}</td>
            <td className="numeric font-bold text-red-600">{row.shortage > 0 ? reportNumber(row.shortage) : '—'}</td>
            <td>{row.unit}</td>
          </tr>)}
        </tbody>
      </table>
      {!rows.length && <p className="inventory-report-empty">{loading ? 'Memuat laporan…' : error ? 'Laporan belum tersedia.' : 'Tidak ada barang yang stoknya mencapai minimum. Barang tanpa stok minimum tidak dipantau di laporan ini.'}</p>}
    </div>
  </div>;
}
