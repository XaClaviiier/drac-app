import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Download, Printer, RefreshCw, Send, ShoppingCart } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/apiClient';
import { localDateKey } from '../lib/date';
import { reportMoney, reportNumber } from '../lib/inventoryReports';
import { buildReorderLines, reorderCategoryOptions, type BalanceRow } from '../lib/reorderReport';
import { buildRequestItems, orderSummary, selectionAfterEdit, selectionBranch, selectionHintText } from '../lib/reorderRequestDraft';
import type { UsageRow } from '../lib/itemUsage';
import { InventoryListToolbar } from '../components/InventoryList';
import AccurateActionRailButton from '../components/AccurateActionRailButton';
import './InventoryReports.css';

type InventoryBalancesReport = {
  canViewCosts: boolean;
  warehouses: Array<{ id: string; name: string; branchId: string; branchName: string }>;
  rows: Array<BalanceRow & { inventoryValue?: number }>;
};
type SalesUsageRow = UsageRow & { soldQty?: number };
type ReceivedRow = { itemId: string; branchId: string; receivedQty: number; lastReceivedAt: string | null };
type Activity = 'all' | 'sold' | 'received' | 'any';
type CreatedStatus = 'draft' | 'submitted' | 'ordered';

const PERIODS = [30, 90, 180, 365] as const;
const ACTIVITIES: Array<[Activity, string]> = [['all', 'Semua'], ['sold', 'Pernah terjual'], ['received', 'Pernah masuk'], ['any', 'Terjual atau masuk']];
const createdText: Record<CreatedStatus, string> = { draft: 'disimpan sebagai Draf', submitted: 'diajukan', ordered: 'dipesan' };
const byKey = <T extends { branchId: string; itemId: string }>(rows: T[], value: (row: T) => number) =>
  Object.fromEntries(rows.map(row => [`${row.branchId}:${row.itemId}`, value(row)]));

export default function StockReorderReport() {
  const { currentBranchId, dataUpdatedAt, data, hasPermission } = useApp();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const warehouseId = params.get('warehouseId') || '';
  const categoryName = params.get('category') || '';
  const activityParam = params.get('activity');
  const activity: Activity = ACTIVITIES.some(([value]) => value === activityParam) ? activityParam as Activity : 'all';
  const daysParam = Number(params.get('days'));
  const days = (PERIODS as readonly number[]).includes(daysParam) ? daysParam : 90;
  const onlyEmpty = params.get('empty') === '1';
  const [search, setSearch] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState<{ branchId: string; report: InventoryBalancesReport } | null>(null);
  const [usageRows, setUsageRows] = useState<SalesUsageRow[]>([]);
  const [receivedRows, setReceivedRows] = useState<ReceivedRow[]>([]);
  const [onOrder, setOnOrder] = useState<Record<string, number>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [supplierId, setSupplierId] = useState('');
  const [requestNotes, setRequestNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [barError, setBarError] = useState('');
  const [created, setCreated] = useState<{ id: string; number: string; status: CreatedStatus } | null>(null);
  const tableRef = useRef<HTMLDivElement>(null);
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
    // Pemakaian, penjualan, dan barang masuk hanya pelengkap; kegagalannya tidak menghalangi laporan.
    const dateTo = localDateKey();
    const from = new Date(); from.setDate(from.getDate() - (days - 1));
    void api.get<{ rows: SalesUsageRow[]; received?: ReceivedRow[] }>(`inventory-reports/usage?branchId=${branch}&dateFrom=${localDateKey(from)}&dateTo=${dateTo}`).then(response => {
      if (!active) return;
      setUsageRows(response.success && response.data ? response.data.rows || [] : []);
      setReceivedRows(response.success && response.data ? response.data.received || [] : []);
    });
    // Jumlah yang sudah dipesan (PO diajukan/dipesan) mencegah pesan ganda; juga pelengkap.
    if (canSeeRequests) void api.get<Record<string, number>>(`purchase-requests/open-quantities?branchId=${branch}`).then(response => {
      if (active) setOnOrder(response.success && response.data && !Array.isArray(response.data) ? response.data : {});
    }); else setOnOrder({});
    return () => { active = false; };
  }, [currentBranchId, dataUpdatedAt, refresh, canSeeRequests, days]);

  const itemsById = useMemo(() => new Map(data.items.map(item => [item.id, item])), [data.items]);
  const avgPerWeek = useMemo(() => byKey(usageRows, row => row.avgPerWeek), [usageRows]);
  const soldQty = useMemo(() => byKey(usageRows, row => row.soldQty ?? 0), [usageRows]);
  const receivedQty = useMemo(() => byKey(receivedRows, row => row.receivedQty), [receivedRows]);

  // Minimum berlaku per cabang (atau default global), jadi stok dijumlahkan per cabang.
  // Bila satu gudang dipilih, hanya stok gudang itu yang dibandingkan.
  const baseOptions = { warehouseId, keyword: search, avgPerWeek, onOrder, soldQty, receivedQty, onlyEmpty, activity };
  const categoryPool = useMemo(
    () => buildReorderLines(report?.rows || [], itemsById, baseOptions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [report, warehouseId, search, itemsById, avgPerWeek, onOrder, soldQty, receivedQty, onlyEmpty, activity],
  );
  const rows = useMemo(
    () => categoryName ? buildReorderLines(report?.rows || [], itemsById, { ...baseOptions, categoryName }) : categoryPool,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [categoryPool, categoryName],
  );
  const categories = useMemo(() => reorderCategoryOptions(categoryPool), [categoryPool]);
  const selectedLines = rows.filter(row => selected.has(row.key));
  const selection = selectionBranch(selectedLines);
  const summary = orderSummary(selectedLines, quantities);
  const allVisibleSelected = rows.length > 0 && rows.every(row => selected.has(row.key));
  const suppliers = data.suppliers.filter(supplier => supplier.isActive);
  const showBranch = new Set(rows.map(row => row.branchId)).size > 1;

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };
  const clearFilters = () => {
    const next = new URLSearchParams(params);
    for (const key of ['warehouseId', 'category', 'activity', 'days', 'empty']) next.delete(key);
    setParams(next, { replace: true });
  };
  const filterCount = [warehouseId, categoryName, activity !== 'all', days !== 90, onlyEmpty].filter(Boolean).length;

  const toggleRow = (key: string) => setSelected(current => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const toggleAll = () => setSelected(allVisibleSelected ? new Set() : new Set(rows.map(row => row.key)));
  const editQuantity = (key: string, raw: string) => {
    setQuantities(current => ({ ...current, [key]: raw }));
    setSelected(current => selectionAfterEdit(current, key, raw));
  };

  const process = async (status: CreatedStatus) => {
    if (saving) return;
    if (!selection.ok) return;
    const built = buildRequestItems(selectedLines, quantities);
    if (!built.ok) {
      const line = selectedLines.find(row => row.key === built.key);
      setBarError(`Jumlah ${line?.name ?? 'barang'} harus bilangan bulat minimal 1.`);
      tableRef.current?.querySelector<HTMLInputElement>(`[data-quantity-key="${CSS.escape(built.key)}"]`)?.focus();
      return;
    }
    setSaving(true); setBarError(''); setCreated(null);
    const response = await api.create('purchase-requests', { branchId: selection.branchId, supplierId, notes: requestNotes, items: built.items, status });
    setSaving(false);
    if (response.success && response.data?.id) {
      setCreated({ id: String(response.data.id), number: String(response.data.requestNumber ?? ''), status });
      setSelected(new Set()); setQuantities({}); setRequestNotes('');
      setRefresh(value => value + 1);
    } else setBarError(response.message || 'Purchase Order gagal dibuat.');
  };

  const canViewCosts = Boolean(report?.canViewCosts);
  const costOf = (row: (typeof rows)[number]) => row.averageCost || itemsById.get(row.itemId)?.purchasePrice || 0;
  const itemCount = new Set(rows.map(row => row.itemId)).size;
  const zeroStockCount = rows.filter(row => row.quantity <= 0).length;
  const orderValue = rows.reduce((total, row) => total + row.suggestedQty * costOf(row), 0);
  const selectedValue = selectedLines.reduce((total, row) => {
    const quantity = Number(quantities[row.key] ?? row.suggestedQty);
    return total + (Number.isInteger(quantity) && quantity > 0 ? quantity * costOf(row) : 0);
  }, 0);
  const selectedUnit = new Set(selectedLines.map(row => row.unit)).size === 1 ? selectedLines[0]?.unit : 'unit';

  const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
  const openReceipt = () => {
    if (currentBranchId === 'ALL') { window.alert('Pilih satu cabang di bagian atas sebelum membuat penerimaan. Semua Cabang hanya untuk melihat data.'); return; }
    navigate('/receipts/new');
  };

  const downloadCsv = () => {
    const headers = ['Kode', 'Barang', 'Cabang', 'Gudang', 'Stok Saat Ini', 'Stok Minimum', 'Target', 'Terpakai/Minggu', 'Terjual', 'Saran Pesan', 'Satuan'];
    const csvRows = rows.map(row => [row.code, row.name, row.branchName, row.warehouseName, row.quantity, row.minStock, row.targetStock ?? '', row.avgPerWeek, row.soldQty, row.suggestedQty, row.unit].map(csvCell));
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

  const orderOptions = [
    { label: 'Simpan Draf', onSelect: () => void process('draft'), disabled: saving || !selection.ok },
    ...(hasPermission('request:order') ? [{ label: 'Pesan ke Supplier', onSelect: () => void process('ordered'), disabled: !supplierId || saving || !selection.ok }] : []),
  ];

  return <div className="inventory-report app-fill-stack">
    <header className="inventory-report-header">
      <div><h1>Stok Kurang / Perlu Dipesan</h1><p>Barang yang stoknya mencapai minimum cabang atau kosong. Isi jumlah pesan lalu buat Purchase Order.</p></div>
      <Link className="inventory-report-button print:hidden" to="/reports">Daftar Laporan</Link>
    </header>
    {error && <div role="alert" className="inventory-report-error">{error}</div>}
    <p className="reorder-summary-strip">
      <span>Kritis <b>{itemCount}</b></span>
      <button type="button" className="print:hidden" aria-pressed={onlyEmpty} onClick={() => setParam('empty', onlyEmpty ? '' : '1')}>Stok kosong <b>{zeroStockCount}</b></button>
      <span className="hidden print:inline">Stok kosong <b>{zeroStockCount}</b></span>
      {canViewCosts && <span>Estimasi <b>{reportMoney(orderValue)}</b></span>}
    </p>
    {created && <div role="status" className="reorder-created print:hidden">
      Purchase Order {created.number} {createdText[created.status]}. <Link to={`/requests/${encodeURIComponent(created.id)}`}>Buka</Link>
    </div>}
    <div className="print:hidden">
      <InventoryListToolbar name="Stok Kurang" search={search} onSearch={setSearch} placeholder="Cari kode, barang, kategori, gudang…"
        count={rows.length} filterCount={filterCount} clearFilters={clearFilters} applyLabel="Terapkan Filter"
        filters={<>
          <label>Gudang<select aria-label="Filter gudang" value={warehouseId} onChange={event => setParam('warehouseId', event.target.value)}><option value="">Semua Gudang</option>{report?.warehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.branchName} · {warehouse.name}</option>)}</select></label>
          <label>Kategori<select aria-label="Filter kategori" value={categoryName} onChange={event => setParam('category', event.target.value)}><option value="">Semua Kategori</option>{categories.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
          <label>Periode<select aria-label="Periode penjualan" value={days} onChange={event => setParam('days', event.target.value === '90' ? '' : event.target.value)}>{PERIODS.map(value => <option key={value} value={value}>{value} hari</option>)}</select></label>
          <label>Aktivitas<select aria-label="Filter aktivitas" value={activity} onChange={event => setParam('activity', event.target.value === 'all' ? '' : event.target.value)}>{ACTIVITIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="reorder-check"><input type="checkbox" checked={onlyEmpty} onChange={event => setParam('empty', event.target.checked ? '1' : '')}/>Hanya stok kosong (≤ 0)</label>
        </>}
        actions={<button type="button" onClick={() => setRefresh(value => value + 1)} disabled={loading} className="stock-movement-tool-button" title="Muat ulang laporan" aria-label="Muat ulang laporan"><RefreshCw size={18} className={loading ? 'animate-spin' : undefined}/></button>}
        tools={<>
          <button type="button" onClick={openReceipt} className="stock-movement-tool-button" title="Terima Barang" aria-label="Terima Barang"><ShoppingCart size={18}/></button>
          <button type="button" onClick={() => window.print()} disabled={!rows.length} className="stock-movement-tool-button" title="Cetak laporan" aria-label="Cetak laporan"><Printer size={18}/></button>
          <button type="button" onClick={downloadCsv} disabled={!rows.length} className="stock-movement-tool-button" title="Unduh CSV" aria-label="Unduh CSV"><Download size={18}/></button>
        </>}/>
    </div>
    <div ref={tableRef} className="inventory-report-table app-table-scroll" aria-busy={loading}>
      <table><thead><tr>
        {canCreateRequest && <th className="print:hidden"><input type="checkbox" aria-label="Pilih semua barang" checked={allVisibleSelected} onChange={toggleAll}/></th>}
        <th>Kode</th><th>Barang</th>{showBranch && <th>Cabang</th>}<th>Gudang</th><th className="numeric">Stok</th><th className="numeric">Min Stok</th><th className="numeric">Target</th>
        <th className="numeric">Terpakai/minggu</th><th className="numeric">Terjual {days} hr</th><th className="numeric">Sudah Dipesan</th>
        <th className="numeric">{canCreateRequest ? 'Jumlah Pesan' : 'Saran Pesan'}</th><th>Satuan</th>
      </tr></thead>
        <tbody>
          {rows.map(row => {
            const typed = quantities[row.key];
            const value = typed ?? (row.suggestedQty > 0 ? String(row.suggestedQty) : '');
            return <tr key={row.key}>
              {canCreateRequest && <td className="print:hidden"><input type="checkbox" aria-label={`Pilih ${row.name} di ${row.branchName}`} checked={selected.has(row.key)} onChange={() => toggleRow(row.key)}/></td>}
              <td>{row.code}</td>
              <td><Link to={`/reports/stock-card?itemId=${encodeURIComponent(row.itemId)}${warehouseId ? `&warehouseId=${encodeURIComponent(warehouseId)}` : ''}`} title="Lihat kartu stok">{row.name}</Link></td>
              {showBranch && <td>{row.branchName}</td>}
              <td>{row.warehouseName}</td>
              <td className={`numeric ${row.quantity <= 0 ? 'text-red-700 font-semibold' : 'text-amber-700 font-medium'}`}>{reportNumber(row.quantity)}</td>
              <td className="numeric text-slate-600">{row.minStock > 0 ? reportNumber(row.minStock) : '—'}</td>
              <td className="numeric text-slate-600">{row.targetStock === null ? '—' : reportNumber(row.targetStock)}</td>
              <td className="numeric text-slate-600">{row.avgPerWeek > 0 ? reportNumber(row.avgPerWeek) : '—'}</td>
              <td className="numeric text-slate-600">{row.soldQty > 0 ? reportNumber(row.soldQty) : '—'}</td>
              <td className="numeric text-slate-600">{row.onOrder > 0 ? reportNumber(row.onOrder) : '—'}</td>
              {canCreateRequest ? <td className="numeric">
                <input className="reorder-qty print:hidden" type="text" inputMode="numeric" data-quantity-key={row.key} aria-label={`Jumlah pesan ${row.name}`} value={value} onChange={event => editQuantity(row.key, event.target.value)}/>
                {typed !== undefined && row.suggestedQty > 0 && typed !== String(row.suggestedQty) && <small className="reorder-suggestion print:hidden">saran {reportNumber(row.suggestedQty)}</small>}
                <span className="hidden print:inline">{row.suggestedQty > 0 ? reportNumber(row.suggestedQty) : '—'}</span>
              </td> : <td className="numeric font-bold text-red-600">{row.suggestedQty > 0 ? reportNumber(row.suggestedQty) : '—'}</td>}
              <td>{row.unit}</td>
            </tr>;
          })}
        </tbody>
      </table>
      {!rows.length && <p className="inventory-report-empty">{loading ? 'Memuat laporan…' : error ? 'Laporan belum tersedia.' : 'Tidak ada barang yang stoknya mencapai minimum atau kosong.'}</p>}
    </div>
    {canCreateRequest && selectedLines.length > 0 && <div data-reorder-order-bar className="reorder-order-bar print:hidden">
      <div className="reorder-order-summary">
        <span>{summary.count} barang · {reportNumber(summary.totalQty)} {selectedUnit}</span>
        {canViewCosts && <strong>Est. {reportMoney(selectedValue)}</strong>}
        {barError && <span role="alert" className="reorder-order-error">{barError}</span>}
        {!selection.ok && <span className="reorder-order-error">{selectionHintText(selection)}</span>}
      </div>
      <label className="reorder-supplier">Supplier<select value={supplierId} onChange={event => setSupplierId(event.target.value)}><option value="">Belum ditentukan</option>{suppliers.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label>
      <label className="reorder-notes">Catatan<input value={requestNotes} maxLength={255} onChange={event => setRequestNotes(event.target.value)}/></label>
      <div className="reorder-order-action" title={selectionHintText(selection) || undefined}>
        <AccurateActionRailButton title="Buat Purchase Order" tone="primary" icon={<Send size={22}/>} disabled={saving || !selection.ok} onClick={() => void process('submitted')} options={orderOptions}/>
        <span>Buat PO</span>
      </div>
    </div>}
  </div>;
}
