import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, List, Printer, RefreshCw, Warehouse } from 'lucide-react';
import { useApp } from '../context/AppContext';
import DocumentTabBar from '../components/DocumentTabBar';
import { InventoryListToolbar } from '../components/InventoryList';
import SearchableMultiSelect from '../components/SearchableMultiSelect';
import { api } from '../lib/apiClient';
import { localDateKey } from '../lib/date';
import { stockMovementSource } from '../lib/stockMovementSource';
import { downloadReportCsv, movementLabels, reportDate, reportNumber, type InventoryReportOptions, type StockCardReportData } from '../lib/inventoryReports';
import { filterStockCardRows, stockCardCsv, stockCardDirections, stockCardPrintHtml, stockCardWarehouseLabel } from '../lib/stockCardReport';
import { ReportCard } from './InventoryReport';
import './InventoryReports.css';
import './StockMovementReport.css';

const pageSize = 100;

export default function StockCardReport() {
  const { currentBranchId, dataUpdatedAt, data, hasPermission } = useApp();
  const [params, setParams] = useSearchParams();
  const [dateFrom, setDateFrom] = useState(() => localDateKey().slice(0, 8) + '01');
  const [dateTo, setDateTo] = useState(localDateKey);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [optionsError, setOptionsError] = useState('');
  const [error, setError] = useState('');
  const [optionsResult, setOptionsResult] = useState<{ branch: string; data: InventoryReportOptions } | null>(null);
  const [result, setResult] = useState<{ key: string; data: StockCardReportData } | null>(null);
  const options = optionsResult?.branch === currentBranchId ? optionsResult.data : null;
  const itemId = params.get('itemId') || '';
  const warehouseParam = params.get('warehouseId') || '';
  // Satu cabang punya satu gudang: tanpa pilihan, gudang itu dipakai langsung.
  const singleWarehouse = options?.warehouses.length === 1 ? options.warehouses[0] : null;
  const warehouseId = singleWarehouse?.id || warehouseParam;
  const search = params.get('search') || '';
  const direction = stockCardDirections.find(([value]) => value === params.get('direction'))?.[0] || 'ALL';
  const validPeriod = Boolean(dateFrom && dateTo && dateFrom <= dateTo);
  const canLoad = Boolean(options && options.items.some(item => item.id === itemId) && validPeriod);
  const query = new URLSearchParams({ branchId: currentBranchId, itemId, warehouseId, dateFrom, dateTo }).toString();
  const report = result?.key === query && canLoad ? result.data : null;
  const changeFilter = (key: string, value: string) => setParams(previous => {
    const next = new URLSearchParams(previous); if (value) next.set(key, value); else next.delete(key); return next;
  }, { replace: true });

  useEffect(() => {
    let active = true;
    setOptionsResult(null); setOptionsError('');
    void api.get<InventoryReportOptions>(`inventory-reports/options?branchId=${encodeURIComponent(currentBranchId)}`).then(response => {
      if (!active) return;
      if (response.success && response.data) setOptionsResult({ branch: currentBranchId, data: response.data });
      else setOptionsError(response.message || 'Pilihan laporan gagal dimuat.');
    });
    return () => { active = false; };
  }, [currentBranchId, dataUpdatedAt, refresh]);
  // Gudang dari cabang lain tidak berlaku lagi setelah cabang diganti: kembali ke Semua Gudang.
  useEffect(() => {
    if (options && warehouseParam && !options.warehouses.some(warehouse => warehouse.id === warehouseParam)) {
      setParams(previous => { const next = new URLSearchParams(previous); next.delete('warehouseId'); return next; }, { replace: true });
    }
  }, [options, warehouseParam, setParams]);
  useEffect(() => {
    let active = true;
    setResult(null); setError(''); setLoading(canLoad);
    if (canLoad) void api.get<StockCardReportData>(`inventory-reports/stock-card?${query}`).then(response => {
      if (!active) return;
      if (response.success && response.data) setResult({ key: query, data: response.data });
      else setError(response.message || 'Kartu stok gagal dimuat.');
      setLoading(false);
    });
    return () => { active = false; };
  }, [query, canLoad, refresh, dataUpdatedAt]);
  useEffect(() => { setPage(1); }, [query, search, direction]);

  const rows = useMemo(() => filterStockCardRows(report?.rows || [], search, direction), [report, search, direction]);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const showWarehouse = Boolean(report && !report.warehouse);
  const columnCount = showWarehouse ? 8 : 7;
  const itemLabel = (id: string) => { const item = options?.items.find(row => row.id === id); return item ? `${item.code} · ${item.name}` : id; };
  const printReport = () => {
    if (!report) return;
    const printWindow = window.open('', '_blank', 'width=1200,height=800');
    if (!printWindow) { setError('Izinkan jendela cetak pada browser, lalu coba lagi.'); return; }
    printWindow.document.write(stockCardPrintHtml(report, rows, data.settings.company.name || 'DOKTER AC MOBIL'));
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };
  const clearFilters = () => setParams(previous => {
    const next = new URLSearchParams(previous); ['warehouseId', 'direction', 'search'].forEach(key => next.delete(key)); return next;
  }, { replace: true });
  const selectedWarehouse = options?.warehouses.find(warehouse => warehouse.id === warehouseId);
  const warehouseLabel = selectedWarehouse ? selectedWarehouse.name : 'Semua Gudang';
  const busy = loading || (!options && !optionsError);

  return <div className="app-module-page inventory-list-page inventory-report stock-movement-report stock-card-report">
    <DocumentTabBar label="Tab Kartu Stok" activeKey="list"><button type="button" aria-current="page" className="app-child-list-tab" aria-label="Kartu stok" title="Kartu stok"><List size={19}/></button></DocumentTabBar>
    <div className="app-fill-stack">
      <InventoryListToolbar name="Kartu Stok" from={dateFrom} to={dateTo} onFrom={value => { setDateFrom(value); if (!value) setDateTo(''); }} onTo={setDateTo}
        search={search} onSearch={value => changeFilter('search', value)} placeholder="Cari nomor, keterangan, gudang…" count={busy ? '—' : rows.length}
        primaryFilters={<span className="reorder-branch-label" title="Gudang aktif"><Warehouse size={14} aria-hidden="true"/><b>{warehouseLabel}</b></span>}
        filterCount={[Boolean(warehouseParam), direction !== 'ALL'].filter(Boolean).length} clearFilters={clearFilters} applyLabel="Tutup" onApply={() => undefined}
        filters={<>{!singleWarehouse && <label>Gudang<select aria-label="Gudang kartu stok" value={warehouseParam} onChange={event => changeFilter('warehouseId', event.target.value)}>
            <option value="">Semua Gudang</option>{options?.warehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.branchName} · {warehouse.name}</option>)}
          </select></label>}
          <label>Arah<select aria-label="Arah kartu stok" value={direction} onChange={event => changeFilter('direction', event.target.value)}>{stockCardDirections.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></>}
        actions={<><button type="button" className="stock-movement-tool-button" aria-label="Perbarui kartu stok" title="Perbarui kartu stok" onClick={() => setRefresh(value => value + 1)} disabled={loading}><RefreshCw size={18}/></button>
          <div className="stock-card-item-picker searchable-multi-inline"><SearchableMultiSelect key={itemId} label="Barang" allLabel="Pilih barang…" values={itemId ? [itemId] : []} options={options?.items.map(item => item.id) || []}
            optionLabel={itemLabel} onChange={values => changeFilter('itemId', values[values.length - 1] || '')}/></div></>}
        tools={<><button type="button" className="stock-movement-tool-button" aria-label="Cetak kartu stok" title="Cetak kartu stok" onClick={printReport} disabled={!report}><Printer size={18}/></button>
          <button type="button" className="stock-movement-tool-button" aria-label="Unduh CSV kartu stok" title="Unduh CSV kartu stok" onClick={() => report && downloadReportCsv(`kartu-stok-${report.item.code}.csv`, stockCardCsv(report, rows))} disabled={!report}><Download size={18}/></button></>}/>
      {report && <p className="stock-card-subtitle">{report.item.code} · {report.item.name} · {stockCardWarehouseLabel(report)} · Satuan: {report.item.unit}</p>}
      {(error || optionsError || !validPeriod) && <div role="alert" className="inventory-report-error">{optionsError || error || 'Isi periode yang valid. Tanggal awal harus sebelum atau sama dengan tanggal akhir.'}</div>}
      <div className="inventory-report-summary"><ReportCard label="Saldo Awal" value={report ? reportNumber(report.opening) : '—'}/><ReportCard label="Masuk" value={report ? reportNumber(report.incoming) : '—'}/><ReportCard label="Keluar" value={report ? reportNumber(report.outgoing) : '—'}/><ReportCard label="Saldo Akhir" value={report ? reportNumber(report.closing) : '—'}/></div>
      <section className="inventory-report-table stock-movement-paper app-table-scroll app-table-scroll--fill inventory-list-report-table" aria-busy={busy}>
        <table><thead><tr><th>Tanggal</th><th>Nomor Sumber</th><th>Transaksi</th><th>Keterangan</th>{showWarehouse && <th>Gudang</th>}<th className="numeric">Masuk</th><th className="numeric">Keluar</th><th className="numeric">Saldo</th></tr></thead>
          <tbody>{report && currentPage === 1 && <tr className="opening-row"><td>{reportDate(report.dateFrom)}</td><td colSpan={columnCount - 2}>Saldo Awal</td><td className="numeric">{reportNumber(report.opening)}</td></tr>}
            {visibleRows.map((row, index) => {
              const source = stockMovementSource(row, data);
              return <tr key={`${row.id}:${row.warehouseId || ''}:${index}`}><td>{reportDate(row.occurredAt || row.createdAt)}</td><td>{source && hasPermission(source.permission) ? <Link to={source.path}>{row.referenceNumber || row.id}</Link> : row.referenceNumber || row.id}</td><td>{movementLabels[row.movementType] || row.movementType}</td><td>{row.notes || '—'}</td>{showWarehouse && <td>{row.warehouseName}<small>{row.branchName}</small></td>}<td className="numeric">{row.incoming ? reportNumber(row.incoming) : '—'}</td><td className="numeric">{row.outgoing ? reportNumber(row.outgoing) : '—'}</td><td className="numeric">{reportNumber(row.balance || 0)}</td></tr>;
            })}</tbody>
          {report && currentPage === pageCount && <tfoot><tr><td>{reportDate(report.dateTo)}</td><td colSpan={showWarehouse ? 4 : 3}>Saldo Akhir</td><td className="numeric">{reportNumber(report.incoming)}</td><td className="numeric">{reportNumber(report.outgoing)}</td><td className="numeric">{reportNumber(report.closing)}</td></tr></tfoot>}
        </table>
        {!rows.length && <p className="inventory-report-empty">{busy && canLoad ? 'Memuat kartu stok…' : report ? 'Tidak ada mutasi sesuai periode dan filter yang dipilih.' : 'Pilih barang untuk menampilkan kartu stok.'}</p>}
      </section>
      <div className="stock-movement-pagination inventory-list-pagination">
        <div><span>{rows.length ? `${reportNumber((currentPage - 1) * pageSize + 1)}–${reportNumber(Math.min(currentPage * pageSize, rows.length))} dari ${reportNumber(rows.length)} baris` : '0 baris'}</span>
          <small>Cetak dan CSV mencakup seluruh hasil filter.</small></div>
        <div className="inventory-report-actions"><button type="button" aria-label="Halaman sebelumnya" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={18}/></button><span>Halaman {currentPage} / {pageCount}</span><button type="button" aria-label="Halaman berikutnya" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}><ChevronRight size={18}/></button></div>
      </div>
    </div>
  </div>;
}
