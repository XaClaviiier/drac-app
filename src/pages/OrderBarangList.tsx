import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, RefreshCw, ShoppingCart } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/apiClient';
import { purchaseRequestStatusLabels } from '../lib/purchaseRequestText';
import { InventoryListToolbar } from '../components/InventoryList';
import type { PurchaseRequest, PurchaseRequestStatus } from '../types';
import './InventoryReports.css';
import './OrderBarang.css';

// Status lama "ordered" ditampilkan dan difilter sebagai Diajukan.
const STATUS_FILTERS: Array<[PurchaseRequestStatus, string]> = [['draft', 'Draf'], ['submitted', 'Diajukan'], ['partial', 'Diterima Sebagian'], ['received', 'Diterima'], ['closed', 'Ditutup'], ['cancelled', 'Dibatalkan']];
const statusGroup = (status: PurchaseRequestStatus): PurchaseRequestStatus => status === 'ordered' ? 'submitted' : status;

const dateLabel = (timestamp: string) => timestamp.slice(0, 10).split('-').reverse().join('/');

export default function OrderBarangList({ visible, tabs, refreshKey }: { visible: boolean; tabs: ReactNode; refreshKey: number }) {
  const { currentBranchId, hasPermission } = useApp();
  const navigate = useNavigate();
  const [status, setStatus] = useState<PurchaseRequestStatus | ''>('');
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
      && `${request.requestNumber} ${request.notes} ${request.requestedByName ?? ''}`.toLocaleLowerCase('id-ID').includes(keyword));
  }, [requests, status, search]);

  const openNew = () => {
    if (currentBranchId === 'ALL') { window.alert('Pilih satu cabang di bagian atas sebelum membuat Order Barang.'); return; }
    navigate('/requests/new');
  };
  const open = (id: string) => navigate('/requests/view/' + encodeURIComponent(id));

  return <div className={visible ? 'app-module-page inventory-list-page' : 'hidden'}>
    {tabs}
    <section className="app-fill-stack">
      <InventoryListToolbar name="Order Barang" search={search} onSearch={setSearch} placeholder="Cari nomor, catatan, peminta…"
        count={filtered.length} filterCount={status ? 1 : 0} clearFilters={() => setStatus('')}
        filters={<label>Status
          <select aria-label="Status Order Barang" value={status} onChange={event => setStatus(event.target.value as PurchaseRequestStatus | '')}>
            <option value="">Semua status</option>
            {STATUS_FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>}
        actions={<>
          {hasPermission('request:create') && <button type="button" className="stock-movement-tool-button" onClick={openNew} title="Order Barang Baru" aria-label="Order Barang Baru"><Plus size={20}/></button>}
          {hasPermission('request:create') && (hasPermission('report:view') || hasPermission('report:inventory')) && <button type="button" className="stock-movement-tool-button"
            onClick={() => navigate('/reports/stock-reorder')} title="Dari Stok Kurang" aria-label="Buat Order Barang dari Stok Kurang"><ShoppingCart size={18}/></button>}
          <button type="button" className="stock-movement-tool-button" onClick={() => setRefresh(value => value + 1)} disabled={loading} title="Perbarui daftar" aria-label="Perbarui daftar"><RefreshCw size={18}/></button>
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
