import { useState, type ReactNode } from 'react';
import { Download, Filter, Plus, Printer, RefreshCw, Search } from 'lucide-react';
import ActiveFilterResetButton from '../../components/ActiveFilterResetButton';
import IndonesianDateInput from '../../components/IndonesianDateInput';
import { ui } from '../../components/ui/interfaceStandards';
import { WORK_ORDER_ATTENTION_LABELS } from '../../lib/workOrderAttention';
import type { Permission, WorkOrder } from '../../types';
import { closeActionMenuAfterChoice, handleActionMenuBlur, handleActionMenuKeyDown, handleActionMenuToggle } from './actionMenu';
import type { useWorkOrderListFilters } from './useWorkOrderListFilters';

type ListFilters = Pick<ReturnType<typeof useWorkOrderListFilters>,
  | 'searchTerm' | 'setSearchTerm' | 'dateFrom' | 'dateTo' | 'setWorkOrderFromDate' | 'setWorkOrderToDate'
  | 'filterStatus' | 'setFilterStatus' | 'filterAttention' | 'setFilterAttention' | 'periodFilter' | 'activeFilterCount'>;

export interface WorkOrderListToolbarProps {
  filters: ListFilters;
  resetWorkOrderFilters: () => void;
  hasPermission: (permission: Permission) => boolean;
  openNewRegistration: () => void;
  handleRefresh: () => unknown;
  isLoading: boolean;
  desktopWOs: WorkOrder[];
  printWorkOrder: (wo: WorkOrder) => unknown;
  workOrderCount: number;
  columnPicker: ReactNode;
}

/** Toolbar daftar WO: cari, rentang tanggal, filter status/perhatian, cetak, kolom, dan jumlah. */
export default function WorkOrderListToolbar({
  filters, resetWorkOrderFilters, hasPermission, openNewRegistration, handleRefresh, isLoading, desktopWOs, printWorkOrder, workOrderCount, columnPicker,
}: WorkOrderListToolbarProps) {
  const {
    searchTerm, setSearchTerm, dateFrom, dateTo, setWorkOrderFromDate, setWorkOrderToDate,
    filterStatus, setFilterStatus, filterAttention, setFilterAttention, periodFilter, activeFilterCount,
  } = filters;
  const [showFilterPanel, setShowFilterPanel] = useState(false);
  return (
    <div className="app-workorder-mobile-toolbar border-y border-gray-300 bg-[#eeeeee] px-2 py-2 shadow-sm lg:px-3">
      <div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-2 lg:flex lg:flex-wrap lg:gap-x-2 lg:gap-y-1.5">
        <div className="order-5 col-span-4 relative min-w-0 w-full lg:ml-auto lg:min-w-[260px] lg:flex-[0_1_360px] xl:min-w-[300px]">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Cari WO, perusahaan, PIC, supir, telepon, atau plat..."
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            className={`${ui.search} w-full pl-9 pr-3`}
          />
        </div>
        <div className="order-3 flex min-w-0 items-center gap-2 lg:order-1 lg:flex-shrink-0">
          <IndonesianDateInput clearable value={dateFrom} onChange={setWorkOrderFromDate} ariaLabel="Tanggal awal Order Kerja" title="Tanggal awal Order Kerja" className="h-9 min-w-0 w-full text-xs sm:text-sm lg:w-36" />
          <span className="text-xs text-gray-500">s/d</span>
          <IndonesianDateInput clearable value={dateTo} min={dateFrom || undefined} disabled={!dateFrom} onChange={setWorkOrderToDate} ariaLabel="Tanggal akhir Order Kerja" title="Tanggal akhir Order Kerja" className="h-9 min-w-0 w-full text-xs sm:text-sm lg:w-36" />
        </div>
        {hasPermission('wo:create') && <button type="button" onClick={openNewRegistration} className="order-1 inline-flex h-9 w-11 flex-shrink-0 items-center justify-center rounded bg-blue-800 text-white shadow-sm hover:bg-blue-700 lg:order-3 lg:w-14"><Plus className="h-5 w-5" /></button>}
        <button type="button" onClick={() => void handleRefresh()} disabled={isLoading} className="order-2 inline-flex h-9 w-11 flex-shrink-0 items-center justify-center rounded border border-blue-600 bg-white text-blue-700 hover:bg-blue-50 disabled:opacity-50 lg:order-4" title="Refresh data">
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
        <ActiveFilterResetButton active={activeFilterCount > 0} onReset={resetWorkOrderFilters} className="order-4 lg:order-1" />
        <div className="order-4 relative flex-shrink-0 lg:order-1" tabIndex={-1} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setShowFilterPanel(false); }}>
          <button type="button" onClick={() => setShowFilterPanel(value => !value)} className={`inline-flex h-9 items-center gap-1 rounded border px-2 text-xs font-semibold sm:gap-2 sm:px-3 sm:text-sm ${showFilterPanel || activeFilterCount > 0 ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-blue-600 bg-white text-blue-700 hover:bg-blue-50'}`} title="Filter daftar WO"><Filter className="h-4 w-4" /> Filter{activeFilterCount > 0 && <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] leading-none text-white">{activeFilterCount}</span>}</button>
          {showFilterPanel && <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[min(360px,calc(100vw-16px))] rounded-xl border border-gray-200 bg-white p-4 shadow-xl lg:left-0 lg:right-auto lg:w-[min(360px,calc(100vw-24px))]">
            <div className="mb-3 flex items-center justify-between border-b border-gray-100 pb-2"><strong className="text-sm text-gray-800">Filter Order Kerja</strong><button type="button" onClick={resetWorkOrderFilters} className="text-xs font-semibold text-blue-700 hover:underline">Clear</button></div>
            <label className="mt-3 block text-xs font-semibold text-gray-600">Status WO
              <select value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)} className="mt-1 h-10 w-full rounded border border-gray-400 bg-white px-3 text-sm font-normal outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-300">
                <option value="">Semua</option>
                <option value="active">Aktif — Register &amp; Dikerjakan</option>
                <option value="inactive">Nonaktif — Selesai &amp; Lost Sales</option>
                <option value="Register">Register</option>
                <option value="Proses">Dikerjakan</option>
                <option value="Selesai">Selesai</option>
                <option value="Closed">Lost Sales</option>
              </select>
            </label>
            <label className="mt-3 block text-xs font-semibold text-gray-600">Perhatian
              <select value={filterAttention} onChange={(event) => setFilterAttention(event.target.value as typeof filterAttention)} className="mt-1 h-10 w-full rounded border border-gray-400 bg-white px-3 text-sm font-normal outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-300">
                <option value="all">Semua</option>
                <option value="attention">Butuh Tindakan</option>
                <option value="overdue">Terlambat / Kritis</option>
                {Object.entries(WORK_ORDER_ATTENTION_LABELS).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => setShowFilterPanel(false)} className="mt-4 h-10 w-full rounded-lg bg-blue-600 text-sm font-semibold text-white">Terapkan Filter</button>
          </div>}
        </div>
        {(periodFilter === 'custom' && (dateFrom || dateTo) && dateFrom !== dateTo) && <span className="order-4 text-xs text-blue-700 lg:order-1">{dateFrom || 'Awal'} s.d. {dateTo || 'Akhir'}</span>}
        <div className="order-2 hidden h-0 basis-full lg:block" />
        <div className="order-6 hidden flex-wrap items-center gap-2 lg:flex xl:flex-nowrap">
        <button type="button" className="inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded border border-gray-300 bg-white text-gray-600 hover:bg-gray-50" title="Download"><Download className="h-4 w-4" /></button>
        <details data-wo-action-menu className="relative" onToggle={handleActionMenuToggle} onBlur={handleActionMenuBlur} onKeyDown={handleActionMenuKeyDown}>
          <summary aria-label="Cetak Order Kerja" title="Cetak Order Kerja" className="inline-flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded border border-gray-300 bg-white text-gray-600 hover:bg-gray-50"><Printer className="h-4 w-4" /></summary>
          <div onClick={closeActionMenuAfterChoice} className="absolute right-0 z-50 max-h-64 w-72 overflow-auto rounded border bg-white py-1 text-sm shadow-lg">
            {desktopWOs.map(wo => <button type="button" key={wo.id} onClick={() => printWorkOrder(wo)} className="block w-full px-3 py-2 text-left hover:bg-blue-50">{wo.woNumber} · {wo.customerName}</button>)}
            {!desktopWOs.length && <p className="px-3 py-2 text-gray-500">Tidak ada WO untuk dicetak.</p>}
          </div>
        </details>
        {columnPicker}
        </div>
        <span className="order-6 hidden h-9 min-w-14 items-center justify-center rounded border border-gray-300 bg-white px-3 text-sm text-gray-700 lg:flex">{workOrderCount}</span>
      </div>
    </div>
  );
}
