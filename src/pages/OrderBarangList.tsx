import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Plus, Printer, RefreshCw, ShoppingCart } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/apiClient';
import { purchaseRequestStatusLabels } from '../lib/purchaseRequestText';
import { downloadReportCsv } from '../lib/inventoryReports';
import { InventoryListToolbar, matchesInventoryPeriod, useInventoryPeriod } from '../components/InventoryList';
import type { PurchaseRequest, PurchaseRequestStatus } from '../types';
import './InventoryReports.css';
import './OrderBarang.css';

// Status lama "ordered" ditampilkan dan difilter sebagai Diajukan.
const STATUS_FILTERS: Array<[PurchaseRequestStatus, string]> = [['draft', 'Draf'], ['submitted', 'Diajukan'], ['partial', 'Diterima Sebagian'], ['received', 'Diterima'], ['closed', 'Ditutup'], ['cancelled', 'Dibatalkan']];
const statusGroup = (status: PurchaseRequestStatus): PurchaseRequestStatus => status === 'ordered' ? 'submitted' : status;

const dateLabel = (timestamp: string) => timestamp.slice(0, 10).split('-').reverse().join('/');
const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);

export default function OrderBarangList({ visible, tabs, refreshKey }: { visible: boolean; tabs: ReactNode; refreshKey: number }) {
  const { currentBranchId, hasPermission } = useApp();
  const navigate = useNavigate();
  const [status, setStatus] = useState<PurchaseRequestStatus | ''>('');
  const [requester, setRequester] = useState('');
  const period = useInventoryPeriod();
  const [search, setSearch] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [requests, setRequests] = useState<PurchaseRequest[]>([]);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true); setError('');
    void api.get<PurchaseRequest[]>(`purchase-requests?branchId=${encodeURIComponent(currentBranchId)}`).then(response => {
      if (!active) return;
      if (response.success && Array.isArray(response.data)) setRequests(response.data);
      else { setRequests([]); setError(response.message || 'Daftar Order Barang gagal dimuat.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, [currentBranchId, refresh, refreshKey, visible]);

  const filtered = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase('id-ID');
    return requests.filter(request => (!status || statusGroup(request.status) === status)
      && (!requester || (request.requestedByName || '') === requester)
      && matchesInventoryPeriod(request.requestedAt.slice(0, 10), period.from, period.to)
      && `${request.requestNumber} ${request.notes} ${request.requestedByName ?? ''}`.toLocaleLowerCase('id-ID').includes(keyword));
  }, [requests, status, requester, period.from, period.to, search]);
  const requesters = useMemo(() => [...new Set(requests.map(request => request.requestedByName || '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id-ID')), [requests]);
  const clearFilters = () => { setStatus(''); setRequester(''); period.onFrom(''); };

  const openNew = () => {
    if (currentBranchId === 'ALL') { window.alert('Pilih satu cabang di bagian atas sebelum membuat Order Barang.'); return; }
    navigate('/requests/new');
  };
  const open = (id: string) => navigate('/requests/view/' + encodeURIComponent(id));
  const showBranch = currentBranchId === 'ALL';
  const exportRows = () => filtered.map(request => [request.requestNumber, dateLabel(request.requestedAt), ...(showBranch ? [request.branchName] : []),
    request.requestedByName || '', request.items.length, purchaseRequestStatusLabels[request.status], request.notes]);
  const exportHeaders = ['No.', 'Tanggal', ...(showBranch ? ['Cabang'] : []), 'Diminta Oleh', 'Item', 'Status', 'Catatan'];
  const downloadCsv = () => downloadReportCsv(`order-barang-${new Date().toISOString().slice(0, 10)}.csv`, [exportHeaders, ...exportRows()]);
  const printList = () => {
    const popup = window.open('', '_blank', 'width=1100,height=800');
    if (!popup) { window.alert('Izinkan pop-up untuk membuka pratinjau cetak Order Barang.'); return; }
    const periodLabel = !period.from ? 'Semua tanggal' : !period.to || period.to === period.from ? `Tanggal ${dateLabel(period.from)}` : `Periode ${dateLabel(period.from)} s.d. ${dateLabel(period.to)}`;
    const head = exportHeaders.map(label => `<th>${escapeHtml(label)}</th>`).join('');
    const body = exportRows().map(row => `<tr>${row.map(cell => `<td>${escapeHtml(cell || '—')}</td>`).join('')}</tr>`).join('');
    popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Daftar Order Barang</title><style>body{font-family:Arial,sans-serif;margin:24px;color:#172033}h1{margin:0 0 4px;font-size:20px}.meta{color:#667085;font-size:12px;margin-bottom:16px}table{width:100%;border-collapse:collapse;font-size:11px}th{background:#1e40af;color:white;text-align:left;padding:7px;border:1px solid #1e3a8a}td{padding:6px 7px;border:1px solid #d0d5dd}tr:nth-child(even){background:#f8fafc}@media print{body{margin:8mm}}</style></head><body><h1>DOKTER AC MOBIL — Daftar Order Barang</h1><div class="meta">${escapeHtml(periodLabel)} · Dicetak ${escapeHtml(new Date().toLocaleString('id-ID'))} · ${filtered.length} order</div><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table><script>window.onload=()=>window.print()</script></body></html>`);
    popup.document.close();
  };

  return <div className={visible ? 'app-module-page inventory-list-page' : 'hidden'}>
    {tabs}
    <section className="app-fill-stack">
      <InventoryListToolbar name="Order Barang" {...period} search={search} onSearch={setSearch} placeholder="Cari nomor, catatan, peminta…"
        count={filtered.length} filterCount={[status, requester, period.from].filter(Boolean).length} clearFilters={clearFilters}
        filters={<>
          <label>Diminta Oleh
            <select aria-label="Diminta Oleh" value={requester} onChange={event => setRequester(event.target.value)}>
              <option value="">Semua peminta</option>
              {requesters.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label>Status
            <select aria-label="Status Order Barang" value={status} onChange={event => setStatus(event.target.value as PurchaseRequestStatus | '')}>
              <option value="">Semua status</option>
              {STATUS_FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </>}
        actions={<>
          {hasPermission('request:create') && <button type="button" className="stock-movement-tool-button" onClick={openNew} title="Order Barang Baru" aria-label="Order Barang Baru"><Plus size={20}/></button>}
          <button type="button" className="stock-movement-tool-button" onClick={() => setRefresh(value => value + 1)} disabled={loading} title="Perbarui daftar" aria-label="Perbarui daftar"><RefreshCw size={18}/></button>
          {hasPermission('request:create') && (hasPermission('report:view') || hasPermission('report:inventory')) && <button type="button" className="stock-movement-tool-button order-barang-tool-label"
            onClick={() => navigate('/reports/stock-reorder')} title="Dari Stok Kurang" aria-label="Daftar Barang kurang: buat Order Barang dari Stok Kurang"><ShoppingCart size={18}/><span>Daftar Barang</span></button>}
        </>}
        tools={<>
          <button type="button" className="stock-movement-tool-button" onClick={printList} disabled={!filtered.length} title="Cetak daftar Order Barang" aria-label="Cetak daftar Order Barang"><Printer size={18}/></button>
          <button type="button" className="stock-movement-tool-button" onClick={downloadCsv} disabled={!filtered.length} title="Unduh CSV" aria-label="Unduh CSV daftar Order Barang"><Download size={18}/></button>
        </>}/>
      {error && <div role="alert" className="inventory-report-error">{error}</div>}
      <div className="app-table-scroll app-table-scroll--fill inventory-report-table" aria-busy={loading}>
        <table className="order-barang-table">
          <thead><tr>
            <th>No.</th><th>Tanggal</th>{currentBranchId === 'ALL' && <th>Cabang</th>}<th>Diminta Oleh</th><th className="numeric">Item</th><th>Status</th><th>Catatan</th>
          </tr></thead>
          <tbody>
            {filtered.map(request => <tr key={request.id} tabIndex={0} onClick={() => open(request.id)}
              onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(request.id); } }}>
              <td className="order-barang-number">{request.requestNumber}</td>
              <td>{dateLabel(request.requestedAt)}</td>
              {currentBranchId === 'ALL' && <td>{request.branchName}</td>}
              <td>{request.requestedByName || '—'}</td>
              <td className="numeric">{request.items.length}</td>
              <td><span className={`order-barang-status order-barang-status--${statusGroup(request.status)}`}>{purchaseRequestStatusLabels[request.status]}</span></td>
              <td className="order-barang-notes" title={request.notes}>{request.notes || '—'}</td>
            </tr>)}
          </tbody>
        </table>
        {!filtered.length && <p className="inventory-report-empty">{loading ? 'Memuat Order Barang…' : error ? 'Daftar belum tersedia.'
          : requests.length ? 'Tidak ada Order Barang yang cocok dengan filter.' : 'Belum ada Order Barang. Tekan + untuk membuat order, atau tombol keranjang untuk memesan dari Stok Kurang.'}</p>}
      </div>
    </section>
  </div>;
}
