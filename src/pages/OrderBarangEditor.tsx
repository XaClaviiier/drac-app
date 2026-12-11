import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Building2, ListChecks, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/apiClient';
import { localDateKey } from '../lib/date';
import { reportNumber } from '../lib/inventoryReports';
import { buildReorderLines, reorderCategoryOptions } from '../lib/reorderReport';
import { buildRequestItems, orderSummary, orderUnitTotals, orderedKeys } from '../lib/reorderRequestDraft';
import { useReorderData } from '../hooks/useReorderData';
import { useBeforeUnloadWarning } from '../hooks/useBeforeUnloadWarning';
import useAccurateDialogs from '../hooks/useAccurateDialogs';
import { availableTransitions, formatPurchaseRequestText, purchaseRequestStatusLabels } from '../lib/purchaseRequestText';
import type { PurchaseRequest, PurchaseRequestStatus } from '../types';
import { receiptLinesFromOrder } from '../lib/receiptFromOrder';
import AccurateFormActionRail, { RAIL_SAVE_DRAFT_LABEL } from '../components/AccurateFormActionRail';
import SearchableMultiSelect from '../components/SearchableMultiSelect';
import { useOrderBarangSession } from './OrderBarangWorkspace';
import './InventoryReports.css';
import './OrderBarang.css';

type SaveStatus = 'draft' | 'submitted';
const DAYS = 90;
const dateLabel = (key: string) => key.split('-').reverse().join('/');

export default function OrderBarangEditor({ mode }: { mode: 'new' | 'view' }) {
  const { id = '' } = useParams();
  if (mode === 'view') return <OrderBarangView key={id}/>;
  return <NewOrderBarang/>;
}

type DraftLine = { id: string; itemId: string; quantity: string; note: string };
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
  const [lines, setLines] = useState<DraftLine[]>([]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const response = await api.get<PurchaseRequest>('purchase-requests/' + encodeURIComponent(id));
    if (response.success && response.data) {
      const loaded = response.data;
      setOrder(loaded);
      setNotes(loaded.notes);
      setLines(loaded.items.map(item => ({ id: item.id, itemId: item.itemId, quantity: String(item.quantity), note: item.note })));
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
  const shortItems = order.items.flatMap(item => {
    const short = item.remainingQuantity ?? Math.max(0, item.quantity - item.receivedQuantity);
    return short > 0 ? [{ id: item.id, label: `${item.name} ${reportNumber(short)} ${item.unit}` }] : [];
  });
  const receivable = RECEIVABLE.includes(order.status) && hasPermission('receipt:create') && currentBranchId === order.branchId;
  const receiveHint = !RECEIVABLE.includes(order.status) ? 'Order ini tidak sedang menunggu barang.'
    : currentBranchId !== order.branchId ? `Pilih cabang ${order.branchName} di bagian atas untuk menerima barang.` : '';
  const itemsById = new Map(order.items.map(item => [item.id, item]));
  const dirty = editable && (notes !== order.notes || lines.length !== order.items.length
    || lines.some(line => line.quantity !== String(itemsById.get(line.id)?.quantity) || line.note !== itemsById.get(line.id)?.note));
  const shownItems = editable ? lines.flatMap(line => itemsById.get(line.id) ?? []) : order.items;
  const editLine = (lineId: string, change: Partial<DraftLine>) => setLines(rows => rows.map(row => row.id === lineId ? { ...row, ...change } : row));

  const saveDraft = async (): Promise<boolean> => {
    const items = lines.map(line => ({ itemId: line.itemId, quantity: Number(line.quantity), note: line.note }));
    if (!items.length) { setError('Order Barang wajib memuat minimal satu barang.'); return false; }
    if (items.some(item => !Number.isInteger(item.quantity) || item.quantity < 1)) { setError('Jumlah setiap barang harus bilangan bulat minimal 1.'); return false; }
    setBusy(true); setError(''); setNotice('');
    const response = await api.update('purchase-requests', order.id, { notes, items });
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
          <label><span>Tanggal</span><input readOnly value={dateLabel(order.requestedAt.slice(0, 10))}/></label>
          <label><span>Diminta Oleh</span><input readOnly value={order.requestedByName || '—'}/></label>
          <label><span>Catatan</span><input readOnly={!editable} value={notes} maxLength={255} onChange={event => setNotes(event.target.value)}/></label>
        </div>
        <div className="inventory-report-table app-table-scroll order-barang-lines order-barang-lines--view">
          <table><thead><tr>
            <th>Kode</th><th>Barang</th><th className="numeric">Diminta</th><th className="numeric">Diterima</th><th className="numeric">Sisa</th><th>Satuan</th><th>Catatan</th>{editable && <th className="print:hidden"><span className="sr-only">Hapus baris</span></th>}
          </tr></thead>
            <tbody>
              {shownItems.map(item => {
                const line = lines.find(row => row.id === item.id);
                const remaining = item.remainingQuantity ?? Math.max(0, item.quantity - item.receivedQuantity);
                return <tr key={item.id}>
                  <td>{item.code}</td>
                  <td>{item.name}</td>
                  <td className="numeric">{editable && line
                    ? <input className="reorder-qty" type="text" inputMode="numeric" aria-label={`Jumlah ${item.name}`} value={line.quantity} onChange={event => editLine(item.id, { quantity: event.target.value })}/>
                    : reportNumber(item.quantity)}</td>
                  <td className="numeric">{reportNumber(item.receivedQuantity)}</td>
                  <td className={`numeric ${remaining > 0 && order.status !== 'cancelled' ? 'font-semibold text-amber-700' : 'text-slate-500'}`}>{reportNumber(remaining)}</td>
                  <td>{item.unit}</td>
                  <td>{editable && line
                    ? <input className="order-barang-note-input" aria-label={`Catatan ${item.name}`} maxLength={255} value={line.note} onChange={event => editLine(item.id, { note: event.target.value })}/>
                    : item.note || '—'}</td>
                  {editable && <td className="print:hidden"><button type="button" className="order-barang-link" disabled={lines.length <= 1}
                    onClick={() => setLines(rows => rows.filter(row => row.id !== item.id))}>Hapus</button></td>}
                </tr>;
              })}
            </tbody>
          </table>
        </div>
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
          remove={order.status === 'draft' && hasPermission('request:delete') ? { title: 'Hapus draf', disabled: busy, onClick: () => void remove() } : undefined}/>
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

function NewOrderBarang() {
  const { currentBranchId, currentUser, data } = useApp();
  const { renderTabs, rememberDocument, refreshList } = useOrderBarangSession();
  const navigate = useNavigate();
  const branchChosen = currentBranchId !== 'ALL';
  const [refresh, setRefresh] = useState(0);
  const { rows: balanceRows, avgPerWeek, soldQty, receivedQty, onOrder, loading, error } = useReorderData(currentBranchId, DAYS, refresh);
  const [search, setSearch] = useState('');
  const [categoryNames, setCategoryNames] = useState<string[]>([]);
  const [includeAll, setIncludeAll] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [requestedById, setRequestedById] = useState(currentUser?.id ?? '');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const tableRef = useRef<HTMLDivElement>(null);

  const itemsById = useMemo(() => new Map(data.items.map(item => [item.id, item])), [data.items]);
  const base = { keyword: '', avgPerWeek, onOrder, soldQty, receivedQty };
  // Semua barang yang bisa dipesan; jumlah yang sudah diketik tetap ikut walau baris tersembunyi oleh filter.
  const pool = useMemo(() => buildReorderLines(balanceRows, itemsById, { ...base, includeAll: true }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [balanceRows, itemsById, avgPerWeek, onOrder, soldQty, receivedQty]);
  const shortage = useMemo(() => buildReorderLines(balanceRows, itemsById, base),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [balanceRows, itemsById, avgPerWeek, onOrder, soldQty, receivedQty]);
  const ordered = orderedKeys(quantities);
  const selectedLines = pool.filter(line => ordered.has(line.key));
  const summary = orderSummary(selectedLines, quantities);
  const unitTotals = orderUnitTotals(selectedLines, quantities);
  const listed = includeAll ? pool : shortage;
  const categories = useMemo(() => [...new Set([...reorderCategoryOptions(listed), ...categoryNames])], [listed, categoryNames]);
  const keyword = search.trim().toLocaleLowerCase('id-ID');
  const displayRows = (reviewing ? selectedLines : listed).filter(line =>
    (!categoryNames.length || categoryNames.includes(line.categoryName || 'Tanpa Kategori'))
    && `${line.code} ${line.name} ${line.categoryName}`.toLocaleLowerCase('id-ID').includes(keyword));
  const branchName = branchChosen ? data.branches.find(branch => branch.id === currentBranchId)?.name || currentBranchId : 'Semua Cabang';
  // Seperti Diterima Oleh di Terima Barang: akun aktif yang bertugas di cabang order.
  const requesters = data.users.filter(user => user.isActive && (user.branchId === currentBranchId || user.branchIds?.includes(currentBranchId) || user.isOwner));
  const dirty = selectedLines.length > 0 || notes.trim() !== '';
  useBeforeUnloadWarning(dirty && !saving);

  const save = async (status: SaveStatus) => {
    if (saving || !branchChosen) return;
    if (!selectedLines.length) { setSaveError('Isi jumlah pesan pada barang yang akan dipesan.'); return; }
    const built = buildRequestItems(selectedLines, quantities);
    if (!built.ok) {
      const line = selectedLines.find(row => row.key === built.key);
      setSaveError(`Jumlah ${line?.name ?? 'barang'} harus bilangan bulat minimal 1.`);
      tableRef.current?.querySelector<HTMLInputElement>(`[data-quantity-key="${CSS.escape(built.key)}"]`)?.focus();
      return;
    }
    setSaving(true); setSaveError('');
    const response = await api.create('purchase-requests', { branchId: currentBranchId, requestedById, notes, items: built.items, status });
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
        <div className="order-barang-header">
          <label><span>Cabang</span><input readOnly value={branchName}/></label>
          <label><span>Tanggal</span><input readOnly value={dateLabel(localDateKey())}/></label>
          <label><span>Diminta Oleh</span><select disabled={disabled} value={requestedById} onChange={event => setRequestedById(event.target.value)}>
            {!requesters.some(user => user.id === requestedById) && <option value={requestedById}>{currentUser?.name || 'Akun ini'}</option>}
            {requesters.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
          </select></label>
          <label><span>Catatan</span><input disabled={disabled} value={notes} maxLength={255} placeholder="Opsional" onChange={event => setNotes(event.target.value)}/></label>
        </div>
        <div className="order-barang-toolbar">
          <SearchableMultiSelect label="Kategori" allLabel="Semua Kategori" values={categoryNames} options={categories} onChange={setCategoryNames}/>
          <label className="stock-movement-quick-search"><Search size={17}/><input aria-label="Cari barang" placeholder="Cari kode, barang…" value={search} onChange={event => setSearch(event.target.value)}/></label>
          <button type="button" className="order-barang-toggle" aria-pressed={includeAll} onClick={() => setIncludeAll(value => !value)}>Tampilkan semua barang</button>
          <button type="button" className="order-barang-toggle" aria-pressed={reviewing} disabled={!selectedLines.length && !reviewing} onClick={() => setReviewing(value => !value)}><ListChecks size={15} aria-hidden="true"/>Cek Pesanan ({summary.count})</button>
          <button type="button" className="order-barang-link" disabled={loading} onClick={() => setRefresh(value => value + 1)}>Muat ulang</button>
        </div>
        {error && <div role="alert" className="inventory-report-error">{error}</div>}
        <div ref={tableRef} className="inventory-report-table app-table-scroll order-barang-lines" aria-busy={loading}>
          <table><thead><tr>
            <th>Kode</th><th>Barang</th><th className="numeric">Stok</th><th className="numeric">Min Stok</th><th className="numeric">Target</th>
            <th className="numeric">Terpakai/minggu</th><th className="numeric">Terjual {DAYS} hr</th><th className="numeric">Sudah Dipesan</th>
            <th className="numeric">Jumlah Pesan</th><th>Satuan</th>
          </tr></thead>
            <tbody>
              {displayRows.map(row => <tr key={row.key}>
                <td>{row.code}</td>
                <td>{row.name}</td>
                <td className={`numeric ${row.quantity <= 0 ? 'text-red-700 font-semibold' : row.minStock > 0 && row.quantity <= row.minStock ? 'text-amber-700 font-medium' : ''}`}>{reportNumber(row.quantity)}</td>
                <td className="numeric text-slate-600">{row.minStock > 0 ? reportNumber(row.minStock) : '—'}</td>
                <td className="numeric text-slate-600">{row.targetStock === null ? '—' : reportNumber(row.targetStock)}</td>
                <td className="numeric text-slate-600">{row.avgPerWeek > 0 ? reportNumber(row.avgPerWeek) : '—'}</td>
                <td className="numeric text-slate-600">{row.soldQty > 0 ? reportNumber(row.soldQty) : '—'}</td>
                <td className="numeric text-slate-600">{row.onOrder > 0 ? reportNumber(row.onOrder) : '—'}</td>
                <td className="numeric">
                  <input className="reorder-qty" type="text" inputMode="numeric" data-quantity-key={row.key} aria-label={`Jumlah pesan ${row.name}`} disabled={disabled}
                    placeholder={row.suggestedQty > 0 ? String(row.suggestedQty) : ''} value={quantities[row.key] ?? ''}
                    onChange={event => { const value = event.target.value; setQuantities(current => ({ ...current, [row.key]: value })); }}/>
                </td>
                <td>{row.unit}</td>
              </tr>)}
            </tbody>
          </table>
          {!displayRows.length && <p className="inventory-report-empty">{loading ? 'Memuat barang…' : error ? 'Daftar barang belum tersedia.'
            : includeAll || reviewing ? 'Tidak ada barang yang cocok.' : 'Tidak ada barang yang stoknya kurang. Tekan "Tampilkan semua barang" untuk memesan barang lain.'}</p>}
        </div>
        <footer className="order-barang-summary">
          <span title={unitTotals.map(total => `${reportNumber(total.qty)} ${total.unit}`).join(' · ') || undefined}><strong>{summary.count}</strong> Item ({reportNumber(summary.totalQty)})</span>
          {saveError && <span role="alert" className="order-barang-error">{saveError}</span>}
        </footer>
        <AccurateFormActionRail className="order-barang-rail" ariaLabel="Aksi Order Barang"
          save={{ title: 'Simpan', disabled, onClick: () => void save('submitted'), options: [{ label: RAIL_SAVE_DRAFT_LABEL, onSelect: () => void save('draft'), disabled }] }}
          print={{ disabled: true, title: 'Cetak tersedia setelah disimpan' }}/>
        <div className="order-barang-mobile-actions">
          <button type="button" disabled={disabled} onClick={() => void save('submitted')}>{saving ? 'Menyimpan…' : 'Simpan'}</button>
          <button type="button" disabled={disabled} onClick={() => void save('draft')}>{RAIL_SAVE_DRAFT_LABEL}</button>
        </div>
      </div>
    </div>
  </div>;
}
