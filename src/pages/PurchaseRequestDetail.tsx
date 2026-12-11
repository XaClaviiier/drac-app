import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Printer, RefreshCw, Save, Trash2 } from 'lucide-react';
import ReceiptShareButton from '../components/ReceiptShareButton';
import { useApp } from '../context/AppContext';
import { api } from '../lib/apiClient';
import { availableTransitions, formatPurchaseRequestText, purchaseRequestStatusLabels } from '../lib/purchaseRequestText';
import type { PurchaseRequest, PurchaseRequestStatus } from '../types';
import './InventoryReports.css';
import useAccurateDialogs from '../hooks/useAccurateDialogs';

type DraftLine = { itemId: string; code: string; name: string; unit: string; quantity: string; note: string };

const transitionLabels: Partial<Record<PurchaseRequestStatus, string>> = {
  submitted: 'Ajukan',
  ordered: 'Tandai Dipesan',
  received: 'Tandai Diterima',
  cancelled: 'Batalkan',
};

export default function PurchaseRequestDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { data, hasPermission } = useApp();
  const { askAccurateConfirmation, accurateDialogs } = useAccurateDialogs();
  const [request, setRequest] = useState<PurchaseRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const response = await api.get<PurchaseRequest>(`purchase-requests/${encodeURIComponent(id)}`);
    if (response.success && response.data) {
      const loaded = response.data;
      setRequest(loaded);
      setSupplierId(loaded.supplierId || '');
      setNotes(loaded.notes);
      setLines(loaded.items.map(item => ({ itemId: item.itemId, code: item.code, name: item.name, unit: item.unit, quantity: String(item.quantity), note: item.note })));
    } else { setRequest(null); setError(response.message || 'Purchase Order tidak ditemukan.'); }
    setLoading(false);
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  const editable = request?.status === 'draft' && hasPermission('request:edit');
  const transitions = useMemo(
    () => (request && hasPermission('request:edit') ? availableTransitions(request.status, hasPermission('request:order')) : []),
    [request, hasPermission],
  );
  const suppliers = data.suppliers.filter(supplier => supplier.isActive);

  const save = async () => {
    if (!request) return;
    const items = lines.map(line => ({ itemId: line.itemId, quantity: Number(line.quantity), note: line.note }));
    if (!items.length) { setError('Purchase Order wajib memuat minimal satu barang.'); return; }
    if (items.some(item => !Number.isInteger(item.quantity) || item.quantity < 1)) { setError('Jumlah setiap barang harus bilangan bulat minimal 1.'); return; }
    setBusy(true); setError(''); setNotice('');
    const response = await api.update('purchase-requests', request.id, { supplierId, notes, items });
    setBusy(false);
    if (response.success) { setNotice('Perubahan disimpan.'); await load(); } else setError(response.message || 'Perubahan gagal disimpan.');
  };

  const changeStatus = async (next: PurchaseRequestStatus) => {
    if (!request) return;
    if (next === 'cancelled' && !await askAccurateConfirmation({ title: 'Batalkan Purchase Order', message: `Batalkan Purchase Order ${request.requestNumber}? Tindakan ini tidak dapat dibatalkan.`, confirmLabel: 'Batalkan Purchase Order', destructive: true })) return;
    setBusy(true); setError(''); setNotice('');
    const response = await api.create(`purchase-requests/${encodeURIComponent(request.id)}/status`, { status: next });
    setBusy(false);
    if (response.success) { setNotice('Status diperbarui.'); await load(); } else setError(response.message || 'Status gagal diperbarui.');
  };

  const remove = async () => {
    if (!request || !await askAccurateConfirmation({ title: 'Konfirmasi Penghapusan', message: `Hapus draft ${request.requestNumber}?`, confirmLabel: 'Hapus', destructive: true })) return;
    setBusy(true); setError('');
    const response = await api.remove('purchase-requests', request.id);
    setBusy(false);
    if (response.success) navigate('/requests', { replace: true }); else setError(response.message || 'Draf gagal dihapus.');
  };

  const shareText = request ? formatPurchaseRequestText({
    ...request,
    supplierName: suppliers.find(supplier => supplier.id === supplierId)?.name ?? request.supplierName,
  }) : '';

  return <div className="inventory-report app-fill-stack">{accurateDialogs}
    <header className="inventory-report-header">
      <div>
        <h1>{request?.requestNumber || 'Purchase Order'}</h1>
        <p>{request ? `${request.branchName} · ${purchaseRequestStatusLabels[request.status]} · dibuat ${request.requestedByName || '—'} pada ${request.requestedAt.slice(0, 16)}` : 'Detail Purchase Order'}</p>
      </div>
      <div className="inventory-report-actions print:hidden">
        <Link className="inventory-report-button" to="/requests">Daftar Purchase Order</Link>
        <button onClick={() => void load()} disabled={loading || busy} aria-label="Muat ulang"><RefreshCw size={17}/></button>
        {request && <button onClick={() => window.print()}><Printer size={17}/>Cetak</button>}
        {request && <ReceiptShareButton text={shareText} subject="Purchase Order" />}
      </div>
    </header>
    {error && <div role="alert" className="inventory-report-error">{error}</div>}
    {notice && <p role="status" className="px-1 text-sm text-emerald-700">{notice}</p>}
    {request && <>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm">Supplier (opsional)
          {editable && suppliers.length > 0
            ? <select value={supplierId} onChange={event => setSupplierId(event.target.value)} className="mt-1 block h-9 w-full rounded border border-slate-300 bg-white px-2"><option value="">Belum ditentukan</option>{suppliers.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select>
            : <p className="mt-1 h-9 leading-9 font-medium">{request.supplierName || '—'}</p>}
        </label>
        <label className="text-sm">Catatan
          {editable
            ? <input value={notes} maxLength={255} onChange={event => setNotes(event.target.value)} className="mt-1 block h-9 w-full rounded border border-slate-300 bg-white px-3" />
            : <p className="mt-1 h-9 leading-9 font-medium">{request.notes || '—'}</p>}
        </label>
      </div>
      <div className="inventory-report-table app-table-scroll" aria-busy={loading}>
        <table><thead><tr><th>Kode</th><th>Barang</th><th className="numeric">Jumlah</th><th>Satuan</th><th>Catatan</th>{request.status === 'ordered' || request.status === 'received' ? <th className="numeric">Diterima</th> : null}{editable && <th className="print:hidden">Aksi</th>}</tr></thead>
          <tbody>
            {(editable ? lines : request.items.map(item => ({ ...item, quantity: String(item.quantity) }))).map((line, index) => <tr key={line.itemId}>
              <td>{line.code}</td>
              <td>{line.name}</td>
              <td className="numeric">{editable
                ? <input aria-label={`Jumlah ${line.name}`} type="number" min="1" step="1" value={line.quantity} onChange={event => setLines(rows => rows.map((row, position) => position === index ? { ...row, quantity: event.target.value } : row))} className="h-8 w-24 rounded border border-slate-300 bg-white px-2 text-right tabular-nums" />
                : line.quantity}</td>
              <td>{line.unit}</td>
              <td>{editable
                ? <input aria-label={`Catatan ${line.name}`} value={line.note} maxLength={255} onChange={event => setLines(rows => rows.map((row, position) => position === index ? { ...row, note: event.target.value } : row))} className="h-8 w-full min-w-40 rounded border border-slate-300 bg-white px-2" />
                : line.note || '—'}</td>
              {request.status === 'ordered' || request.status === 'received' ? <td className="numeric">{request.items[index]?.receivedQuantity ?? 0}</td> : null}
              {editable && <td className="print:hidden"><button type="button" onClick={() => setLines(rows => rows.filter((_, position) => position !== index))} className="rounded p-1 text-red-600 hover:bg-red-50" aria-label={`Hapus ${line.name} dari Purchase Order`}><Trash2 size={16}/></button></td>}
            </tr>)}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2 print:hidden">
        {editable && <button type="button" disabled={busy} onClick={() => void save()} className="inventory-report-button"><Save size={17}/>Simpan Perubahan</button>}
        {transitions.map(next => <button key={next} type="button" disabled={busy} onClick={() => void changeStatus(next)} className={`inventory-report-button ${next === 'cancelled' ? 'text-red-700' : 'bg-blue-700 text-white'}`}>{transitionLabels[next] || next}</button>)}
        {editable && hasPermission('request:delete') && <button type="button" disabled={busy} onClick={() => void remove()} className="inventory-report-button text-red-700">Hapus Draf</button>}
      </div>
      {editable && <p className="text-xs text-slate-600 print:hidden">Simpan perubahan sebelum mengajukan. Purchase Order yang sudah diajukan tidak dapat diubah isinya.</p>}
    </>}
    {!request && !error && <p className="inventory-report-empty">{loading ? 'Memuat Purchase Order…' : 'Purchase Order tidak ditemukan.'}</p>}
  </div>;
}
