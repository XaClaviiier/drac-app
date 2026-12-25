import DocumentTabBar from '../components/DocumentTabBar';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { PackageCheck, Plus, Printer, RefreshCw, List } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { GoodsReceipt } from '../types';
import { useNavigate } from 'react-router-dom';
import { InventoryColumnHeader, InventoryListToolbar, matchesInventoryPeriod, useInventoryPage, useInventoryPeriod } from '../components/InventoryList';
import { receiptDeliveryLabel, receiptDeliveryOptions } from '../lib/goodsReceiptSharing';
import ReceiptSupplierSelect from '../components/ReceiptSupplierSelect';
import { receiptDateLabel, receiptDescription, receiptQuantitySummary, receiptStatusLabel } from '../lib/goodsReceiptPresentation';
import { buildGoodsReceiptListPrintHtml, defaultReceiptColumns, receiptColumnLabels, type ReceiptColumn } from '../lib/goodsReceiptListPrint';
import useAccurateDialogs from '../hooks/useAccurateDialogs';

const receiptListWidths: Record<ReceiptColumn, number> = {
  number: 138, date: 102, notes: 200, receivedBy: 142, itemCount: 142, warehouse: 145, status: 94, supplier: 142,
};
const supplierSelectWidth = 224;

const legacyReceiptColumnStorageKey = 'drac.receipts.columnOrder.v1';
const validReceiptColumns = (value: unknown): ReceiptColumn[] => Array.isArray(value)
  ? [...new Set(value.filter((column): column is ReceiptColumn => defaultReceiptColumns.includes(column)))] : [];

export default function GoodsReceiptPage({ mode = 'receipt', visible = true, tabs }: { mode?: 'receipt' | 'supplier-mapping'; visible?: boolean; tabs?: ReactNode }) {
  const isSupplierMapping = mode === 'supplier-mapping';
  const navigate = useNavigate();
  const { data, currentBranchId, hasPermission, currentUser, refreshData } = useApp();
  const { accurateDialogs } = useAccurateDialogs();
  const receiptColumnStorageKey = `drac.receipts.columns.v2.${currentUser?.id || currentUser?.username || 'default'}`;

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterReceivedBy, setFilterReceivedBy] = useState('');
  const [filterDeliveryMethod, setFilterDeliveryMethod] = useState('');
  const [filterWarehouse, setFilterWarehouse] = useState('');
  const [filterMapping, setFilterMapping] = useState('');
  const period = useInventoryPeriod();
  const {from: filterFromDate, to: filterToDate} = period;
  const activeFilterCount = [filterStatus, filterReceivedBy, filterDeliveryMethod, filterWarehouse, filterMapping, search.trim()].filter(Boolean).length;
  const resetReceiptFilters = () => {
    setSearch('');
    setFilterStatus('');
    setFilterReceivedBy('');
    setFilterDeliveryMethod('');
    setFilterWarehouse('');
    setFilterMapping('');
  };
  useEffect(() => {
    setFilterWarehouse('');
    setFilterReceivedBy('');
    setFilterDeliveryMethod('');
  }, [currentBranchId]);
  const [receiptColumns, setReceiptColumns] = useState<ReceiptColumn[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(receiptColumnStorageKey) || 'null');
      const order = validReceiptColumns(saved?.order ?? JSON.parse(localStorage.getItem(legacyReceiptColumnStorageKey) || 'null'));
      return [...order, ...defaultReceiptColumns.filter(column => !order.includes(column))];
    } catch { return defaultReceiptColumns; }
  });
  const [hiddenReceiptColumns, setHiddenReceiptColumns] = useState<ReceiptColumn[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(receiptColumnStorageKey) || 'null');
      return validReceiptColumns(saved?.hidden).filter(column => column !== 'number');
    } catch { return []; }
  });
  const visibleReceiptColumns = receiptColumns.filter(column => !hiddenReceiptColumns.includes(column));
  useEffect(() => {
    try {
      localStorage.setItem(receiptColumnStorageKey, JSON.stringify({ order: receiptColumns, hidden: hiddenReceiptColumns }));
    } catch { /* Preferensi tetap berlaku selama halaman terbuka. */ }
  }, [receiptColumnStorageKey, receiptColumns, hiddenReceiptColumns]);
  const setReceiptColumnVisible = (column: ReceiptColumn, visible: boolean) => {
    if (column === 'number') return;
    setHiddenReceiptColumns(current => visible ? current.filter(value => value !== column) : [...new Set([...current, column])]);
  };
  const resetReceiptColumns = () => {
    setReceiptColumns([...defaultReceiptColumns]);
    setHiddenReceiptColumns([]);
  };
  const [receiptSort, setReceiptSort] = useState<{column:ReceiptColumn;direction:'asc'|'desc'}>({column:'date',direction:'desc'});

  const canSeeSuppliers = isSupplierMapping && hasPermission('receipt:supplier');
  const canViewSupplierColumn = hasPermission('purchase:view') || hasPermission('receipt:supplier');
  const displayedReceiptColumns = visibleReceiptColumns.filter(column => column !== 'supplier' || canViewSupplierColumn);
  const receiptListMinWidth = displayedReceiptColumns.reduce((width, column) => width + receiptListWidths[column], canSeeSuppliers ? supplierSelectWidth : 0);
  const activeSuppliers = useMemo(() => data.suppliers.filter(supplier => supplier.isActive)
    .sort((a, b) => a.name.localeCompare(b.name, 'id')), [data.suppliers]);
  const invoicedReceiptIds = useMemo(() => new Set(data.purchaseInvoices.flatMap(invoice => invoice.receiptIds)), [data.purchaseInvoices]);
  const supplierMapped = (receipt: GoodsReceipt) => Boolean(receipt.supplierId);
  const supplierSelect = (receipt: GoodsReceipt) => <ReceiptSupplierSelect receipt={receipt} suppliers={activeSuppliers}
    canEdit={canSeeSuppliers} linked={invoicedReceiptIds.has(receipt.id)}/>;

  const branchReceipts = useMemo(() => data.goodsReceipts
    .filter(receipt => (currentBranchId === 'ALL' || receipt.branchId === currentBranchId)
      && (!isSupplierMapping || receipt.sourceType !== 'Transfer Gudang')), [data.goodsReceipts, currentBranchId, isSupplierMapping]);

  const filtered = useMemo(() => {
    return branchReceipts
      .filter((r) => {
        const q = search.trim().toLowerCase();
        const searchMatch = !q ||
          r.receiptNumber.toLowerCase().includes(q) ||
          (r.transferNumber || '').toLowerCase().includes(q) ||
          receiptDescription(r).toLowerCase().includes(q) ||
          (isSupplierMapping && (r.supplierName || '').toLowerCase().includes(q)) ||
          r.items.some(item => item.itemCode.toLowerCase().includes(q) || item.itemName.toLowerCase().includes(q));
        // Penerimaan yang sudah/sebagian difakturkan tetap termasuk barang diterima.
        const receiptStatus = r.status === 'Difakturkan' || r.status === 'Sebagian' ? 'Diterima' : r.status;
        const statusMatch = !filterStatus || receiptStatus === filterStatus;
        const receiverMatch = !filterReceivedBy || r.receivedBy?.trim() === filterReceivedBy;
        const deliveryMatch = !filterDeliveryMethod || receiptDeliveryLabel(r.deliveryMethod, r.deliveryOther) === filterDeliveryMethod;
        const warehouseMatch = !filterWarehouse || r.warehouseId === filterWarehouse;
        const mappingMatch = !filterMapping || (filterMapping === 'mapped' ? Boolean(r.supplierId) : !r.supplierId);
        const dateMatch = matchesInventoryPeriod(r.date, filterFromDate, filterToDate);
        return searchMatch && statusMatch && receiverMatch && deliveryMatch && warehouseMatch && mappingMatch && dateMatch;
      })
      .sort((a, b) => {
        const documentNumber=(r:GoodsReceipt)=>r.sourceType==='Transfer Gudang'?(r.transferNumber||r.receiptNumber):r.receiptNumber;
        const value=(r:GoodsReceipt):string|number=>{
          if(receiptSort.column==='number')return documentNumber(r);
          if(receiptSort.column==='date')return r.date;
          if(receiptSort.column==='notes')return receiptDescription(r);
          if(receiptSort.column==='receivedBy')return r.receivedBy||'';
          if(receiptSort.column==='itemCount')return r.items.reduce((sum,item)=>sum+item.qty,0);
          if(receiptSort.column==='warehouse')return data.warehouses.find(w=>w.id===r.warehouseId)?.name||'';
          if(receiptSort.column==='supplier')return supplierMapped(r) ? 1 : 0;
          return r.status;
        };
        const av=value(a),bv=value(b);
        const comparison=typeof av==='number'&&typeof bv==='number'?av-bv:String(av).localeCompare(String(bv),'id',{numeric:true,sensitivity:'base'});
        if(comparison!==0)return receiptSort.direction==='asc'?comparison:-comparison;
        return documentNumber(b).localeCompare(documentNumber(a),'id',{numeric:true});
      });
  }, [branchReceipts, data.warehouses, search, isSupplierMapping, filterStatus, filterReceivedBy, filterDeliveryMethod, filterWarehouse, filterMapping, filterFromDate, filterToDate, receiptSort]);

  const receiptPage = useInventoryPage(filtered, JSON.stringify([currentBranchId, filterFromDate, filterToDate, filterStatus, filterReceivedBy, filterDeliveryMethod, filterWarehouse, filterMapping, search, receiptSort]));
  const filterReceivers = useMemo(() => [...new Set(branchReceipts.map(receipt => receipt.receivedBy?.trim() || '').filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'id')), [branchReceipts]);
  const filterDeliveryMethods = useMemo(() => [...new Set<string>([
    ...receiptDeliveryOptions,
    ...branchReceipts.map(receipt => receiptDeliveryLabel(receipt.deliveryMethod, receipt.deliveryOther)),
  ])], [branchReceipts]);
  const filterWarehouses = useMemo(() => data.warehouses
    .filter(warehouse => currentBranchId === 'ALL' || warehouse.branchId === currentBranchId)
    .sort((a, b) => a.name.localeCompare(b.name, 'id')), [data.warehouses, currentBranchId]);

  const moveReceiptColumn=(source:ReceiptColumn,target:ReceiptColumn)=>{
    if(source===target)return;
    setReceiptColumns(current=>{
      const next=[...current];const from=next.indexOf(source);const to=next.indexOf(target);
      if(from<0||to<0)return current;
      next.splice(from,1);next.splice(to,0,source);return next;
    });
  };


  const openNewReceipt=()=>{if(currentBranchId==='ALL'){window.alert('Pilih satu cabang di bagian atas sebelum membuat penerimaan. Semua Cabang hanya untuk melihat data.');return}navigate('/receipts/new')};

  const printReceipts = () => {
    const popup = window.open('', '_blank', 'width=1200,height=850');
    if (!popup) { window.alert('Izinkan pop-up untuk membuka pratinjau cetak penerimaan.'); return; }
    const periodLabel = !filterFromDate ? 'Semua tanggal' : !filterToDate || filterToDate === filterFromDate
      ? `Tanggal ${receiptDateLabel(filterFromDate)}` : `Periode ${receiptDateLabel(filterFromDate)} s.d. ${receiptDateLabel(filterToDate)}`;
    const warehouseLabel = filterWarehouse ? data.warehouses.find(warehouse => warehouse.id === filterWarehouse)?.name || '-'
      : currentBranchId === 'ALL' ? 'Semua gudang' : filterWarehouses.map(warehouse => warehouse.name).join(', ') || 'Semua gudang';
    const filters = [
      `Gudang: ${warehouseLabel}`,
      filterReceivedBy && `Diterima oleh: ${filterReceivedBy}`,
      filterStatus && `Status: ${filterStatus}`,
      filterDeliveryMethod && `Pengiriman: ${filterDeliveryMethod}`,
      filterMapping && `Pemetaan supplier: ${filterMapping === 'mapped' ? 'Sudah dipetakan' : 'Belum dipetakan'}`,
      search.trim() && `Pencarian: ${search.trim()}`,
    ].filter((value): value is string => Boolean(value));
    popup.opener = null;
    popup.document.write(buildGoodsReceiptListPrintHtml({ receipts: filtered, warehouses: data.warehouses, periodLabel, filters, columns: displayedReceiptColumns, includeSupplier: canSeeSuppliers, supplierMapped }));
    popup.document.close();
  };

  return (
    <div className={visible ? "app-module-page inventory-list-page" : "hidden"}>
      {accurateDialogs}
      {tabs ?? <DocumentTabBar label="Tab Daftar Penerimaan" activeKey="list"><div aria-current="page" className="app-child-list-tab" title="Daftar Penerimaan"><List size={20}/></div></DocumentTabBar>}
      <section className="app-fill-stack">
        <InventoryListToolbar name="Penerimaan Barang" {...period} search={search} onSearch={setSearch}
          compact={{ hideColumns: true }}
          placeholder={isSupplierMapping ? 'Cari nomor, barang, supplier…' : 'Cari nomor, barang, keterangan…'} count={filtered.length} filterCount={activeFilterCount} clearFilters={resetReceiptFilters}
          filters={<>{isSupplierMapping && <label>Status pemetaan supplier<select value={filterMapping} onChange={event => setFilterMapping(event.target.value)}>
            <option value="">Semua pemetaan</option><option value="unmapped">Belum dipetakan</option><option value="mapped">Sudah dipetakan</option></select></label>}
            <label>Diterima Oleh
                  <select aria-label="Diterima Oleh" value={filterReceivedBy} onChange={event => setFilterReceivedBy(event.target.value)}>
                    <option value="">Semua penerima</option>
                    {filterReceivers.map(receiver => <option key={receiver} value={receiver}>{receiver}</option>)}
                  </select>
                </label>
                <label>Gudang
                  <select aria-label="Gudang" value={filterWarehouse} onChange={event => setFilterWarehouse(event.target.value)}>
                    <option value="">Semua gudang</option>
                    {filterWarehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}{currentBranchId === 'ALL' && warehouse.branchName ? ` — ${warehouse.branchName}` : ''}</option>)}
                  </select>
                </label>
                <label>Status Penerimaan
                  <select aria-label="Status Penerimaan" value={filterStatus} onChange={event => setFilterStatus(event.target.value)}>
                    <option value="">Semua status</option>
                    {(['Draft', 'Diterima', 'Batal'] as const).map(status => <option key={status} value={status}>{status}</option>)}
                  </select>
                </label>
                <label>Cara Pengiriman
                  <select aria-label="Cara Pengiriman" value={filterDeliveryMethod} onChange={event => setFilterDeliveryMethod(event.target.value)}>
                    <option value="">Semua pengiriman</option>
                    {filterDeliveryMethods.map(method => <option key={method} value={method}>{method}</option>)}
                  </select>
                </label>
          </>}
          actions={<>{!isSupplierMapping && hasPermission('receipt:create') && <button className="stock-movement-tool-button mobile-primary-tool" onClick={openNewReceipt} title="Penerimaan Baru"><Plus size={20}/></button>}
            <button className="stock-movement-tool-button" onClick={() => void refreshData()} title="Perbarui penerimaan"><RefreshCw size={18}/></button></>}
          tools={<button className="stock-movement-tool-button" onClick={printReceipts} title="Cetak daftar penerimaan"><Printer size={18}/></button>}
          columns={<>{receiptColumns.filter(column => column !== 'supplier' || canViewSupplierColumn).map(column => <label key={column}>
            <input type="checkbox" disabled={column === 'number'} checked={visibleReceiptColumns.includes(column)} onChange={event => setReceiptColumnVisible(column, event.target.checked)}/>{receiptColumnLabels[column]}</label>)}
            {canSeeSuppliers && <label><input type="checkbox" checked disabled/>Supplier</label>}
            <button type="button" onClick={resetReceiptColumns}>Kembalikan default</button></>}/>
        {isSupplierMapping && <p className="px-3 pt-2 text-xs text-slate-600">Pilih supplier pada penerimaan. Perubahan tersimpan otomatis dan dapat diubah sebelum difakturkan.</p>}
        <div className="inventory-list-cards space-y-2 lg:hidden">
          {receiptPage.visibleRows.map(r=>{
            const warehouseName=data.warehouses.find(w=>w.id===r.warehouseId)?.name||'-';
            const documentNumber=r.sourceType==='Transfer Gudang'?(r.transferNumber||r.receiptNumber):r.receiptNumber;
            const description=receiptDescription(r);
            const status=receiptStatusLabel(r.status);
            return <article key={r.id} role="button" tabIndex={0} onClick={()=>navigate(`/receipts/view/${encodeURIComponent(r.id)}`)} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();navigate(`/receipts/view/${encodeURIComponent(r.id)}`)}}} className="rounded border border-slate-300 bg-white px-3 py-2.5 shadow-sm active:bg-blue-50">
              {(displayedReceiptColumns.includes('date') || displayedReceiptColumns.includes('status')) && <div className="flex items-start justify-between gap-3">{displayedReceiptColumns.includes('date') && <time className="font-bold text-slate-900">{receiptDateLabel(r.date)}</time>}{displayedReceiptColumns.includes('status') && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${status==='Diterima'?'bg-green-100 text-green-700':status==='Batal'?'bg-red-100 text-red-700':'bg-amber-100 text-amber-700'}`}>{status}</span>}</div>}
              <div className="mt-0.5 font-mono text-[13px] font-semibold text-blue-700">{documentNumber}</div>
              {(visibleReceiptColumns.includes('receivedBy') || visibleReceiptColumns.includes('notes')) && <div className={`mt-2 grid ${visibleReceiptColumns.includes('receivedBy') && visibleReceiptColumns.includes('notes') ? 'grid-cols-[minmax(72px,auto)_1fr]' : 'grid-cols-1'} gap-x-2 border-t border-slate-100 pt-2 text-xs text-slate-700`}>{visibleReceiptColumns.includes('receivedBy') && <span className="truncate font-medium">{r.receivedBy||'-'}</span>}{visibleReceiptColumns.includes('notes') && <span className={`line-clamp-2 break-words ${visibleReceiptColumns.includes('receivedBy') ? 'border-l border-slate-300 pl-2' : ''}`} title={description}>{description}</span>}</div>}
              {(visibleReceiptColumns.includes('itemCount') || visibleReceiptColumns.includes('warehouse')) && <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-2 text-xs">{visibleReceiptColumns.includes('itemCount') && <span className="font-semibold text-slate-800">{r.items.length} item ({receiptQuantitySummary(r.items)})</span>}{visibleReceiptColumns.includes('itemCount') && visibleReceiptColumns.includes('warehouse') && <span className="text-slate-300">|</span>}{visibleReceiptColumns.includes('warehouse') && <span className="truncate text-slate-600" title={warehouseName}>{warehouseName}</span>}</div>}
              {displayedReceiptColumns.includes('supplier') && <div className="mt-2 border-t border-slate-100 pt-2 text-xs text-slate-700"><span className="font-medium text-slate-500">{receiptColumnLabels.supplier}: </span><span className={supplierMapped(r) ? 'font-semibold text-green-700' : 'font-semibold text-red-600'} title={supplierMapped(r) ? 'Supplier sudah dipetakan' : 'Supplier belum dipetakan'}>{supplierMapped(r) ? '✓' : r.sourceType === 'Transfer Gudang' ? '—' : 'X'}</span></div>}
              {canSeeSuppliers && <div className="mt-2 border-t border-slate-100 pt-2"><p className="mb-1 text-[11px] font-medium text-slate-500">Supplier</p>{supplierSelect(r)}</div>}
            </article>
          })}
          {!filtered.length&&<div className="rounded border border-slate-200 bg-white py-14 text-center text-slate-400"><PackageCheck className="mx-auto mb-3 h-10 w-10"/>Belum ada penerimaan barang.</div>}
        </div>
        <div className="app-fill-stack hidden lg:block">
        <div className="app-table-scroll app-table-scroll--fill inventory-report-table stock-movement-paper inventory-document-table"><table className="w-full text-[13px] font-normal text-[#111827]" style={{ minWidth: receiptListMinWidth }}>
          <colgroup>
            {displayedReceiptColumns.map(column => <col key={column} style={{ width: column === 'notes' ? undefined : receiptListWidths[column] }}/>)}
            {canSeeSuppliers && <col style={{ width: supplierSelectWidth }}/>}
          </colgroup>
          <thead className="bg-slate-600 text-[12px] font-semibold text-white"><tr>{displayedReceiptColumns.map(column => <InventoryColumnHeader key={column} column={column} label={receiptColumnLabels[column]} className="p-3 text-left"
          sort={{key: receiptSort.column, direction: receiptSort.direction}} onMove={moveReceiptColumn} onSort={key => setReceiptSort(current => ({column: key, direction: current.column === key && current.direction === 'asc' ? 'desc' : 'asc'}))}/>)}{canSeeSuppliers && <th className="p-3 text-left">Supplier</th>}</tr></thead><tbody>{receiptPage.visibleRows.map(r=><tr key={r.id} tabIndex={0} onClick={()=>navigate(`/receipts/view/${encodeURIComponent(r.id)}`)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();navigate(`/receipts/view/${encodeURIComponent(r.id)}`)}}} className="cursor-pointer border-b border-[#d8d8d8] odd:bg-white even:bg-[#f3f3f3] hover:!bg-[#eaf3ff] focus:!bg-[#d6e8ff] focus:outline-none focus:shadow-[inset_4px_0_0_#2563eb]">{displayedReceiptColumns.map(column=>{
          const base='border-r border-[#d8d8d8] p-3 last:border-r-0';
          if(column==='number')return <td key={column} className={`${base} font-normal text-blue-700 underline-offset-2 hover:underline`}>{r.sourceType==='Transfer Gudang'?(r.transferNumber||r.receiptNumber):r.receiptNumber}</td>;
          if(column==='date')return <td key={column} className={`${base} whitespace-nowrap`}>{receiptDateLabel(r.date)}</td>;
          if(column==='notes')return <td key={column} className={`${base} whitespace-pre-wrap`} title={receiptDescription(r)}>{receiptDescription(r)}</td>;
          if(column==='receivedBy')return <td key={column} className={base}>{r.receivedBy||'-'}</td>;
          if(column==='itemCount')return <td key={column} className={base}>{r.items.length} item ({receiptQuantitySummary(r.items)})</td>;
          if(column==='warehouse')return <td key={column} className={base}>{data.warehouses.find(w=>w.id===r.warehouseId)?.name||'-'}</td>;
          if(column==='supplier')return <td key={column} className={`${base} text-center font-semibold ${supplierMapped(r) ? 'text-green-700' : 'text-red-600'}`} title={supplierMapped(r) ? 'Supplier sudah dipetakan' : 'Supplier belum dipetakan'}>{supplierMapped(r) ? '✓' : r.sourceType === 'Transfer Gudang' ? '—' : 'X'}</td>;
          return <td key={column} className={base}><span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${receiptStatusLabel(r.status)==='Diterima'?'bg-green-100 text-green-700':r.status==='Batal'?'bg-red-100 text-red-700':'bg-amber-100 text-amber-700'}`}>{receiptStatusLabel(r.status)}</span></td>;
        })}{canSeeSuppliers && <td className="p-3">{supplierSelect(r)}</td>}</tr>)}</tbody></table>{!filtered.length&&<div className="py-20 text-center text-slate-400"><PackageCheck className="mx-auto mb-3 h-12 w-12"/>Belum ada penerimaan barang.</div>}</div>
        </div>
        {receiptPage.navigation}
      </section>
    </div>
  );
}
