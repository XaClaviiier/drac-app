import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/apiClient';
import { purchaseRequestStatusLabels } from '../lib/purchaseRequestText';
import type { PurchaseRequest, PurchaseRequestStatus } from '../types';
import './InventoryReports.css';

const statusTone: Record<PurchaseRequestStatus, string> = {
  draft: 'bg-slate-100 text-slate-700',
  submitted: 'bg-amber-100 text-amber-800',
  ordered: 'bg-amber-100 text-amber-800',
  partial: 'bg-blue-100 text-blue-800',
  received: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-red-100 text-red-700',
};

export default function PurchaseRequests() {
  const { currentBranchId, hasPermission } = useApp();
  const [status, setStatus] = useState<PurchaseRequestStatus | ''>('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [requests, setRequests] = useState<PurchaseRequest[]>([]);

  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    const query = new URLSearchParams({ branchId: currentBranchId });
    if (status) query.set('status', status);
    void api.get<PurchaseRequest[]>(`purchase-requests?${query.toString()}`).then(response => {
      if (!active) return;
      if (response.success && Array.isArray(response.data)) setRequests(response.data);
      else { setRequests([]); setError(response.message || 'Daftar Purchase Order gagal dimuat.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, [currentBranchId, status, refresh]);

  return <div className="inventory-report app-fill-stack">
    <header className="inventory-report-header">
      <div><h1>Purchase Order</h1><p>Daftar barang yang diminta cabang untuk dipesan ke supplier</p></div>
      <div className="inventory-report-actions">
        <button onClick={() => setRefresh(value => value + 1)} disabled={loading} aria-label="Perbarui daftar"><RefreshCw size={17}/></button>
        {hasPermission('request:create') && <Link className="inventory-report-button bg-blue-700 text-white" to="/reports/stock-reorder">Buat dari Stok Kurang</Link>}
      </div>
    </header>
    {error && <div role="alert" className="inventory-report-error">{error}</div>}
    <div className="inventory-report-filters">
      <label>Status<select aria-label="Filter status" value={status} onChange={event => setStatus(event.target.value as PurchaseRequestStatus | '')}>
        <option value="">Semua status</option>
        {(Object.keys(purchaseRequestStatusLabels) as PurchaseRequestStatus[]).map(key => <option key={key} value={key}>{purchaseRequestStatusLabels[key]}</option>)}
      </select></label>
    </div>
    <div className="inventory-report-table app-table-scroll" aria-busy={loading}>
      <table><thead><tr><th>Nomor</th><th>Cabang</th><th>Supplier</th><th>Tanggal</th><th>Dibuat oleh</th><th className="numeric">Barang</th><th>Status</th></tr></thead>
        <tbody>
          {requests.map(request => <tr key={request.id}>
            <td><Link to={`/requests/${encodeURIComponent(request.id)}`} className="font-semibold text-blue-700">{request.requestNumber}</Link></td>
            <td>{request.branchName}</td>
            <td>{request.supplierName || '—'}</td>
            <td>{request.requestedAt.slice(0, 10).split('-').reverse().join('/')}</td>
            <td>{request.requestedByName || '—'}</td>
            <td className="numeric">{request.items.length}</td>
            <td><span className={`rounded px-2 py-0.5 text-xs font-semibold ${statusTone[request.status]}`}>{purchaseRequestStatusLabels[request.status]}</span></td>
          </tr>)}
        </tbody>
      </table>
      {!requests.length && <p className="inventory-report-empty">{loading ? 'Memuat permintaan…' : error ? 'Daftar belum tersedia.' : 'Belum ada permintaan barang. Buat dari laporan Stok Kurang / Perlu Dipesan.'}</p>}
    </div>
  </div>;
}
