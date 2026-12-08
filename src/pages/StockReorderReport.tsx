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

  const rows = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase('id-ID');
    const baseRows = report?.rows || [];
    
    return baseRows.filter(row => {
      if (warehouseId && row.warehouseId !== warehouseId) return false;
      
      // Find master item to get minimum stock
      const masterItem = data.items.find(i => i.id === row.itemId);
      const minStock = masterItem ? itemMinimumStock(masterItem) : 0;
      
      // Filter only items where quantity <= minStock (or quantity <= 0 if minStock is 0)
      const isBelowOrEqual = row.quantity <= minStock || (minStock === 0 && row.quantity <= 0);
      if (!isBelowOrEqual) return false;

      return `${row.code} ${row.name} ${row.categoryName} ${row.branchName} ${row.warehouseName}`.toLocaleLowerCase('id-ID').includes(keyword);
    });
  }, [report, warehouseId, search, data.items]);

  const canViewCosts = Boolean(report?.canViewCosts);
  const itemCount = new Set(rows.map(row => row.itemId)).size;
  const zeroStockCount = rows.filter(row => row.quantity <= 0).length;

  const downloadCsv = () => {
    const headers = ['Kode', 'Barang', 'Cabang', 'Gudang', 'Stok Saat Ini', 'Stok Minimum', 'Kurang/Pesan', 'Satuan'];
    const csvRows = rows.map(row => {
      const masterItem = data.items.find(i => i.id === row.itemId);
      const minStock = masterItem ? itemMinimumStock(masterItem) : 0;
      const shortage = Math.max(0, minStock - row.quantity);
      return [row.code, `"${row.name.replace(/"/g, '""')}"`, row.branchName, row.warehouseName, row.quantity, minStock, shortage, row.unit];
    });
    const content = [headers.join(','), ...csvRows.map(r => r.join(','))].join('\n');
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
      <div><h1>Stok Kurang / Perlu Dipesan</h1><p>Daftar barang dengan stok di bawah minimum atau kosong yang perlu segera dipesan ke supplier</p></div>
      <div className="inventory-report-actions print:hidden">
        <Link className="inventory-report-button" to="/reports">Daftar Laporan</Link>
        <button onClick={() => setRefresh(value => value + 1)} disabled={loading} aria-label="Perbarui laporan"><RefreshCw size={17}/></button>
        <button onClick={() => window.print()} disabled={!rows.length}><Printer size={17}/>Cetak</button>
        <button onClick={downloadCsv} disabled={!rows.length}><Download size={17}/>CSV</button>
        <button onClick={() => navigate('/receipts/new')} className="inventory-report-button bg-blue-700 text-white"><ShoppingCart size={17}/>Terima / Pesan</button>
      </div>
    </header>
    {error && <div role="alert" className="inventory-report-error">{error}</div>}
    <div className="inventory-report-summary">
      <ReportCard label="Barang Kritis" value={String(itemCount)} note="perlu perhatian / pemesanan"/>
      <ReportCard label="Stok Kosong (≤ 0)" value={String(zeroStockCount)} note="barang habis di gudang"/>
      {canViewCosts && <ReportCard label="Estimasi Nilai Kekurangan" value={reportMoney(rows.reduce((total, row) => {
        const masterItem = data.items.find(i => i.id === row.itemId);
        const minStock = masterItem ? itemMinimumStock(masterItem) : 0;
        const shortage = Math.max(0, minStock - row.quantity);
        return total + (shortage * (row.averageCost || masterItem?.purchasePrice || 0));
      }, 0))} note="berdasarkan HPP rata-rata"/>}
    </div>
    <div className="inventory-report-filters print:hidden">
      <label className="inventory-report-search"><Search size={17}/><input aria-label="Cari barang atau gudang" placeholder="Cari kode, nama barang, kategori, gudang…" value={search} onChange={event => setSearch(event.target.value)}/></label>
      <label>Gudang<select aria-label="Filter gudang" value={warehouseId} onChange={event => { const next = new URLSearchParams(params); if (event.target.value) next.set('warehouseId', event.target.value); else next.delete('warehouseId'); setParams(next, { replace: true }); }}><option value="">Semua Gudang</option>{report?.warehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.branchName} · {warehouse.name}</option>)}</select></label>
    </div>
    <div className="inventory-report-table app-table-scroll" aria-busy={loading}>
      <table><thead><tr><th>Kode</th><th>Barang</th><th>Cabang</th><th>Gudang</th><th className="numeric">Stok</th><th className="numeric">Min Stok</th><th className="numeric">Kurang (Pesan)</th><th>Satuan</th><th className="print:hidden">Aksi</th></tr></thead>
        <tbody>
          {rows.map(row => {
            const masterItem = data.items.find(i => i.id === row.itemId);
            const minStock = masterItem ? itemMinimumStock(masterItem) : 0;
            const shortage = Math.max(0, minStock - row.quantity);
            return <tr key={`${row.warehouseId}:${row.itemId}`}>
              <td>{row.code}</td>
              <td><Link to={`/reports/stock-card?itemId=${encodeURIComponent(row.itemId)}&warehouseId=${encodeURIComponent(row.warehouseId)}`} title="Lihat kartu stok">{row.name}</Link></td>
              <td>{row.branchName}</td>
              <td>{row.warehouseName}</td>
              <td className={`numeric ${row.quantity <= 0 ? 'text-red-700 font-semibold' : 'text-amber-700 font-medium'}`}>{reportNumber(row.quantity)}</td>
              <td className="numeric text-slate-600">{reportNumber(minStock)}</td>
              <td className="numeric font-bold text-red-600">{reportNumber(shortage > 0 ? shortage : (row.quantity <= 0 ? 1 : 0))}</td>
              <td>{row.unit}</td>
              <td className="print:hidden">
                <button type="button" onClick={() => navigate(`/receipts/new`)} className="rounded bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100">Pesan</button>
              </td>
            </tr>;
          })}
        </tbody>
      </table>
      {!rows.length && <p className="inventory-report-empty">{loading ? 'Memuat laporan…' : error ? 'Laporan belum tersedia.' : 'Bagus! Tidak ada barang dengan stok di bawah minimum atau kosong.'}</p>}
    </div>
  </div>;
}
