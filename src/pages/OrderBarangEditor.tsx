import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, ListChecks, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/apiClient';
import { localDateKey } from '../lib/date';
import { reportNumber } from '../lib/inventoryReports';
import { buildReorderLines, reorderCategoryOptions } from '../lib/reorderReport';
import { buildRequestItems, orderSummary, orderUnitTotals, orderedKeys } from '../lib/reorderRequestDraft';
import { useReorderData } from '../hooks/useReorderData';
import { useBeforeUnloadWarning } from '../hooks/useBeforeUnloadWarning';
import AccurateFormActionRail, { RAIL_SAVE_DRAFT_LABEL } from '../components/AccurateFormActionRail';
import SearchableMultiSelect from '../components/SearchableMultiSelect';
import { useOrderBarangSession } from './OrderBarangWorkspace';
import './InventoryReports.css';
import './OrderBarang.css';

type SaveStatus = 'draft' | 'submitted';
const DAYS = 90;
const dateLabel = (key: string) => key.split('-').reverse().join('/');

export default function OrderBarangEditor({ mode }: { mode: 'new' | 'view' }) {
  if (mode === 'view') return <OrderBarangView/>;
  return <NewOrderBarang/>;
}

function OrderBarangView() {
  const { renderTabs } = useOrderBarangSession();
  return <div className="app-module-page">{renderTabs()}<div className="app-module-panel"/></div>;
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
