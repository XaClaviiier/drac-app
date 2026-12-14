import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Building2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/apiClient';
import { localDateKey } from '../lib/date';
import { reportNumber } from '../lib/inventoryReports';
import { orderRequestItems, type OrderLine } from '../lib/orderBarangLines';
import { useBeforeUnloadWarning } from '../hooks/useBeforeUnloadWarning';
import useAccurateDialogs from '../hooks/useAccurateDialogs';
import { availableTransitions, formatPurchaseRequestText, purchaseRequestStatusLabels } from '../lib/purchaseRequestText';
import type { PurchaseRequest, PurchaseRequestStatus } from '../types';
import { receiptLinesFromOrder } from '../lib/receiptFromOrder';
import AccurateFormActionRail, { RAIL_SAVE_DRAFT_LABEL } from '../components/AccurateFormActionRail';
import IndonesianDateInput from '../components/IndonesianDateInput';
import OrderBarangLines from './OrderBarangLines';
import { useOrderBarangSession } from './OrderBarangWorkspace';
import './InventoryReports.css';
import './OrderBarang.css';

type SaveStatus = 'draft' | 'submitted';
const dateLabel = (key: string) => key.split('-').reverse().join('/');

export default function OrderBarangEditor({ mode }: { mode: 'new' | 'view' }) {
  const { id = '' } = useParams();
  if (mode === 'view') return <OrderBarangView key={id}/>;
  return <NewOrderBarang/>;
}

/** Baris order tersimpan sebagai baris form (jumlah berupa teks isian). */
const linesFromItems = (items: PurchaseRequest['items']): OrderLine[] => items.map(item => ({
  id: item.id, itemId: item.itemId, code: item.code, name: item.name, unit: item.unit, quantity: String(item.quantity), note: item.note,
  receivedQuantity: item.receivedQuantity, remainingQuantity: item.remainingQuantity,
}));
const linesSignature = (lines: OrderLine[]) => JSON.stringify(lines.map(line => [line.itemId, line.quantity.trim(), line.note.trim()]));
const RECEIVABLE: PurchaseRequestStatus[] = ['submitted', 'ordered', 'partial'];
const statusGroup = (status: PurchaseRequestStatus) => status === 'ordered' ? 'submitted' : status;

function OrderBarangView() {
  const { id = '' } = useParams();
  const { currentBranchId, hasPermission, data } = useApp();
  const { renderTabs, rememberDocument, closeDocument, refreshList } = useOrderBarangSession();
  const { askAccurateConfirmation, askAccurateText, accurateDialogs } = useAccurateDialogs();
  const navigate = useNavigate();
  const [order, setOrder] = useState<PurchaseRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState('');
  const [lines, setLines] = useState<OrderLine[]>([]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const response = await api.get<PurchaseRequest>('purchase-requests/' + encodeURIComponent(id));
    if (response.success && response.data) {
      const loaded = response.data;
      setOrder(loaded);
      setNotes(loaded.notes);
      setDate(loaded.requestedAt.slice(0, 10));
      setLines(linesFromItems(loaded.items));
      rememberDocument(loaded.id, loaded.requestNumber);
    } else { setOrder(null); setError(response.message || 'Order Barang tidak ditemukan.'); }
    setLoading(false);
  }, [id, rememberDocument]);
  useEffect(() => { void load(); }, [load]);

  if (!order) return <div className="app-module-page">{renderTabs()}<div className="app-module-panel">
    <p className="p-6 text-center">{loading ? 'Memuat Order Barang…' : error || 'Order Barang tidak ditemukan.'}</p>
  </div></div>;

  const editable = order.status === 'draft' && hasPermission('request:edit');
  const cancellable = hasPermission('request:edit') && availableTransitions(order.status).includes('cancelled');
  const closable = hasPermission('request:edit') && availableTransitions(order.status).includes('closed');
  const deletable = order.status === 'draft' && hasPermission('request:delete');
  const shortItems = order.items.flatMap(item => {
    const short = item.remainingQuantity ?? Math.max(0, item.quantity - item.receivedQuantity);
    return short > 0 ? [{ id: item.id, label: `${item.name} ${reportNumber(short)} ${item.unit}` }] : [];
  });
  const receivable = RECEIVABLE.includes(order.status) && hasPermission('receipt:create') && currentBranchId === order.branchId;
  const receiveHint = !RECEIVABLE.includes(order.status) ? 'Order ini tidak sedang menunggu barang.'
    : currentBranchId !== order.branchId ? `Pilih cabang ${order.branchName} di bagian atas untuk menerima barang.` : '';
  const savedLines = linesFromItems(order.items);
  const dirty = editable && (notes !== order.notes || date !== order.requestedAt.slice(0, 10) || linesSignature(lines) !== linesSignature(savedLines));

  const saveDraft = async (): Promise<boolean> => {
    const built = orderRequestItems(lines);
    if (!built.ok) { setError(built.message); return false; }
    setBusy(true); setError(''); setNotice('');
    const response = await api.update('purchase-requests', order.id, { notes, requestedAt: date, items: built.items });
    setBusy(false);
    if (!response.success) { setError(response.message || 'Perubahan gagal disimpan.'); return false; }
    return true;
  };
  const save = async () => { if (await saveDraft()) { setNotice('Perubahan disimpan.'); refreshList(); await load(); } };
  const changeStatus = async (body: { status: PurchaseRequestStatus; note?: string }, message: string) => {
    setBusy(true); setError(''); setNotice('');
    const response = await api.create(`purchase-requests/${encodeURIComponent(order.id)}/status`, body);
    setBusy(false);
    if (response.success) { setNotice(message); refreshList(); await load(); } else setError(response.message || 'Status gagal diperbarui.');
  };
  const submit = async () => { if (!dirty || await saveDraft()) await changeStatus({ status: 'submitted' }, 'Order Barang diajukan.'); };
  const cancel = async () => {
    if (!await askAccurateConfirmation({ title: 'Batalkan Order Barang', message: `Batalkan ${order.requestNumber}? Order yang dibatalkan tidak bisa diajukan lagi.`, confirmLabel: 'Batalkan Order', destructive: true })) return;
    await changeStatus({ status: 'cancelled' }, 'Order Barang dibatalkan.');
  };
  const closeOrder = async () => {
    const note = await askAccurateText({
      title: `Tutup ${order.requestNumber}?`,
      message: `Sisa barang tidak dinanti lagi dan tidak dihitung Sudah Dipesan. Barang kurang: ${shortItems.map(item => item.label).join(', ')}.`,
      label: 'Keterangan barang yang kurang',
      placeholder: 'Contoh: Freon R134a kosong, belum ada stok',
      confirmLabel: 'Tutup Order',
    });
    if (!note) return;
    await changeStatus({ status: 'closed', note }, 'Order Barang ditutup.');
  };
  const remove = async () => {
    if (!await askAccurateConfirmation({ title: `Hapus draf ${order.requestNumber}?`, message: 'Draf dan daftar barangnya akan dihapus.', confirmLabel: 'Hapus draf', destructive: true })) return;
    setBusy(true); setError('');
    const response = await api.remove('purchase-requests', order.id);
    setBusy(false);
    if (response.success) { refreshList(); closeDocument(order.id); } else setError(response.message || 'Draf gagal dihapus.');
  };
  const copyText = async () => {
    try { await navigator.clipboard.writeText(formatPurchaseRequestText(order)); setNotice('Teks order disalin.'); }
    catch { setError('Teks tidak bisa disalin di perangkat ini.'); }
  };
  const startReceipt = () => navigate('/receipts/new', { state: { fromOrder: { id: order.id, requestNumber: order.requestNumber, lines: receiptLinesFromOrder(order, data.items) } } });

  const moreOptions = [
    { label: 'Terima Barang', onSelect: startReceipt, disabled: !receivable || busy },
    { label: 'Batalkan Order', onSelect: () => void cancel(), disabled: !cancellable || busy },
    { label: 'Tutup Order', onSelect: () => void closeOrder(), disabled: !closable || busy },
    { label: 'Salin teks', onSelect: () => void copyText() },
  ];
  const receipts = order.receipts ?? [];
  return <div className="app-module-page">{accurateDialogs}
    {renderTabs(undefined, busy)}
    <div className="app-module-panel !block !p-0">
      <div className="order-barang-form">
        <div className="order-barang-title">
          <h1>{order.requestNumber}</h1>
          <span className={`order-barang-status order-barang-status--${statusGroup(order.status)}`}>{purchaseRequestStatusLabels[order.status]}</span>
        </div>
        {notice && <p role="status" className="order-barang-success">{notice}</p>}
        {error && <p role="alert" className="order-barang-error">{error}</p>}
        <div className="order-barang-header">
          <label><span>Cabang</span><input readOnly value={order.branchName}/></label>
          <label className="order-barang-header-date"><span>Tanggal</span>{editable
            ? <IndonesianDateInput required ariaLabel="Tanggal Order Barang" value={date} onChange={setDate} disabled={busy} max={localDateKey()}/>
            : <input readOnly value={dateLabel(order.requestedAt.slice(0, 10))}/>}</label>
          <label><span>Diminta Oleh</span><input readOnly value={order.requestedByName || '—'}/></label>
          <label className="order-barang-header-notes"><span>Keterangan</span><textarea className="receipt-notes-field" readOnly={!editable} value={notes} maxLength={255} rows={3} placeholder="Keterangan (opsional)" onChange={event => setNotes(event.target.value)}/></label>
        </div>
        <OrderBarangLines lines={editable ? lines : savedLines} onChange={editable ? setLines : undefined} showProgress={order.status !== 'draft'} disabled={busy}/>
        {order.status === 'closed' && <section className="order-barang-closed" aria-labelledby="order-barang-closed-title">
          <h2 id="order-barang-closed-title">Ditutup{order.closedAt ? ` ${dateLabel(order.closedAt.slice(0, 10))}` : ''}</h2>
          <p>{order.closeNote || 'Tanpa keterangan.'}</p>
          {shortItems.length > 0 && <p>Barang kurang: {shortItems.map(item => item.label).join(', ')}</p>}
        </section>}
        <section className="order-barang-receipts" aria-labelledby="order-barang-receipts-title">
          <h2 id="order-barang-receipts-title">Penerimaan Barang</h2>
          {receipts.length ? <ul>{receipts.map(receipt => <li key={receipt.id}>
            <Link to={`/receipts/view/${encodeURIComponent(receipt.id)}`}>{receipt.receiptNumber}</Link>
            <span>{dateLabel(receipt.date.slice(0, 10))}</span><span>{receipt.status === 'Draft' ? 'Draf' : receipt.status}</span>
          </li>)}</ul> : <p>Belum ada penerimaan.</p>}
          {receiveHint && hasPermission('receipt:create') && <p className="order-barang-hint">{receiveHint}</p>}
        </section>
        <AccurateFormActionRail className="order-barang-rail" ariaLabel="Aksi Order Barang"
          save={{ title: 'Simpan', disabled: !editable || busy, onClick: () => void save(), options: [{ label: 'Ajukan', onSelect: () => void submit(), disabled: !editable || busy }] }}
          print={{ title: 'Cetak', onClick: () => window.print() }}
          more={{ title: receivable ? 'Terima Barang' : 'Salin teks', onClick: receivable ? startReceipt : () => void copyText(), options: moreOptions }}
          remove={{ title: deletable ? 'Hapus draf' : 'Hapus hanya untuk draf. Gunakan Batalkan Order.', disabled: busy || !deletable, onClick: () => void remove() }}/>
        <div className="order-barang-mobile-actions">
          {editable ? <>
            <button type="button" disabled={busy} onClick={() => void submit()}>Ajukan</button>
            <button type="button" disabled={busy} onClick={() => void save()}>Simpan</button>
          </> : receivable ? <>
            <button type="button" disabled={busy} onClick={startReceipt}>Terima Barang</button>
            {closable
              ? <button type="button" disabled={busy} onClick={() => void closeOrder()}>Tutup Order</button>
              : <button type="button" disabled={busy || !cancellable} onClick={() => void cancel()}>Batalkan</button>}
          </> : <>
            <button type="button" onClick={() => window.print()}>Cetak</button>
            <button type="button" onClick={() => void copyText()}>Salin teks</button>
          </>}
        </div>
      </div>
    </div>
  </div>;
}

type ShortageState = { fromShortage?: { lines?: OrderLine[]; source?: 'items' } } | null;

/** Order Barang baru: form seperti Terima Barang. Kosong dari +, atau terisi dari Stok Kurang. */
function NewOrderBarang() {
  const { currentBranchId, currentUser, data } = useApp();
  const { renderTabs, rememberDocument, refreshList } = useOrderBarangSession();
  const navigate = useNavigate();
  const location = useLocation();
  const branchChosen = currentBranchId !== 'ALL';
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [fromShortage, setFromShortage] = useState<'' | 'shortage' | 'items'>('');
  const [requestedById, setRequestedById] = useState(currentUser?.id ?? '');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(localDateKey);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const handledShortage = useRef('');

  // Barang dari Stok Kurang dipakai sekali per navigasi, lalu state router dibersihkan.
  useEffect(() => {
    const incoming = (location.state as ShortageState)?.fromShortage?.lines;
    if (!incoming?.length || handledShortage.current === location.key) return;
    handledShortage.current = location.key;
    setLines(incoming);
    setFromShortage((location.state as ShortageState)?.fromShortage?.source || 'shortage');
    navigate(location.pathname, { replace: true, state: null });
  }, [location.key, location.state, location.pathname, navigate]);

  const branchName = branchChosen ? data.branches.find(branch => branch.id === currentBranchId)?.name || currentBranchId : 'Semua Cabang';
  // Seperti Diterima Oleh di Terima Barang: akun aktif yang bertugas di cabang order.
  const requesters = data.users.filter(user => user.isActive && (user.branchId === currentBranchId || user.branchIds?.includes(currentBranchId) || user.isOwner));
  useBeforeUnloadWarning((lines.length > 0 || notes.trim() !== '') && !saving);

  const save = async (status: SaveStatus) => {
    if (saving || !branchChosen) return;
    const built = orderRequestItems(lines);
    if (!built.ok) { setSaveError(built.message); return; }
    setSaving(true); setSaveError('');
    const response = await api.create('purchase-requests', { branchId: currentBranchId, requestedById, requestedAt: date, notes, items: built.items, status });
    setSaving(false);
    if (!response.success || !response.data?.id) { setSaveError(response.message || 'Order Barang gagal disimpan.'); return; }
    const id = String(response.data.id);
    rememberDocument(id, String(response.data.requestNumber ?? id));
    refreshList();
    navigate('/requests/view/' + encodeURIComponent(id), { replace: true });
  };

  const disabled = !branchChosen || saving;
  return <div className="app-module-page">
    {renderTabs(<span className="reorder-branch-label order-barang-tab-branch" title="Cabang aktif"><Building2 size={14} aria-hidden="true"/><b>{branchName}</b></span>, saving)}
    <div className="app-module-panel !block !p-0">
      <div className="order-barang-form">
        {!branchChosen && <p role="status" className="order-barang-notice">Pilih satu cabang di bagian atas untuk membuat Order Barang.</p>}
        {fromShortage && <p role="status" className="goods-receipt-order-banner">{fromShortage === 'items' ? 'Dari Barang & Jasa · jumlah terisi sampai target stok, atau 1.' : 'Dari Stok Kurang · jumlah terisi saran pesan atau isian Anda.'} Ubah atau tambah barang sebelum menyimpan.</p>}
        <div className="order-barang-header">
          <label><span>Cabang</span><input readOnly value={branchName}/></label>
          <label className="order-barang-header-date"><span>Tanggal</span><IndonesianDateInput required ariaLabel="Tanggal Order Barang" value={date} onChange={setDate} disabled={disabled} max={localDateKey()}/></label>
          <label><span>Diminta Oleh</span><select disabled={disabled} value={requestedById} onChange={event => setRequestedById(event.target.value)}>
            {!requesters.some(user => user.id === requestedById) && <option value={requestedById}>{currentUser?.name || 'Akun ini'}</option>}
            {requesters.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
          </select></label>
          <label className="order-barang-header-notes"><span>Keterangan</span><textarea className="receipt-notes-field" disabled={disabled} value={notes} maxLength={255} rows={3} placeholder="Keterangan (opsional)" onChange={event => setNotes(event.target.value)}/></label>
        </div>
        <OrderBarangLines lines={lines} onChange={branchChosen ? setLines : undefined} disabled={saving}/>
        {saveError && <p role="alert" className="order-barang-error">{saveError}</p>}
        <AccurateFormActionRail className="order-barang-rail" ariaLabel="Aksi Order Barang"
          save={{ title: 'Simpan', disabled, onClick: () => void save('submitted'), options: [{ label: RAIL_SAVE_DRAFT_LABEL, onSelect: () => void save('draft'), disabled }] }}
          print={{ disabled: true, title: 'Cetak tersedia setelah disimpan' }}
          remove={{ disabled: true, title: 'Hapus tersedia setelah data disimpan' }}/>
        <div className="order-barang-mobile-actions">
          <button type="button" disabled={disabled} onClick={() => void save('submitted')}>{saving ? 'Menyimpan…' : 'Simpan'}</button>
          <button type="button" disabled={disabled} onClick={() => void save('draft')}>{RAIL_SAVE_DRAFT_LABEL}</button>
        </div>
      </div>
    </div>
  </div>;
}
