import { useState, type ReactNode } from 'react';
import { Download, MoreHorizontal, Plus, Printer, RefreshCw } from 'lucide-react';
import { InventoryListToolbar } from '../../components/InventoryList';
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

/**
 * Toolbar daftar WO memakai header standar daftar (InventoryListToolbar), sama dengan Penerimaan Barang:
 * rentang tanggal + Filter, lalu + dan muat ulang di kiri, alat, kolom, cari, dan jumlah di kanan.
 */
export default function WorkOrderListToolbar({
  filters, resetWorkOrderFilters, hasPermission, openNewRegistration, handleRefresh, isLoading, desktopWOs, printWorkOrder, workOrderCount, columnPicker,
}: WorkOrderListToolbarProps) {
  const {
    searchTerm, setSearchTerm, dateFrom, dateTo, setWorkOrderFromDate, setWorkOrderToDate,
    filterStatus, setFilterStatus, filterAttention, setFilterAttention, activeFilterCount,
  } = filters;
  const [showMobileTools, setShowMobileTools] = useState(false);
  return (
    <div className={`app-workorder-mobile-toolbar border-y border-transparent p-2 mobile-compact-list ${showMobileTools ? 'mobile-tools-open' : ''}`}>
      <InventoryListToolbar name="Order Kerja"
        from={dateFrom} to={dateTo} onFrom={setWorkOrderFromDate} onTo={setWorkOrderToDate}
        search={searchTerm} onSearch={setSearchTerm} placeholder="Cari WO, perusahaan, PIC, supir, telepon, atau plat..."
        count={workOrderCount} filterCount={activeFilterCount} clearFilters={resetWorkOrderFilters} applyLabel="Terapkan Filter"
        filters={<>
          <label>Status WO
            <select value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)}>
              <option value="">Semua</option>
              <option value="active">Aktif — Register &amp; Dikerjakan</option>
              <option value="inactive">Nonaktif — Selesai &amp; Lost Sales</option>
              <option value="Register">Register</option>
              <option value="Proses">Dikerjakan</option>
              <option value="Selesai">Selesai</option>
              <option value="Closed">Lost Sales</option>
            </select>
          </label>
          <label>Perhatian
            <select value={filterAttention} onChange={(event) => setFilterAttention(event.target.value as typeof filterAttention)}>
              <option value="all">Semua</option>
              <option value="attention">Butuh Tindakan</option>
              <option value="overdue">Terlambat / Kritis</option>
              {Object.entries(WORK_ORDER_ATTENTION_LABELS).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
            </select>
          </label>
        </>}
        actions={<>
          {hasPermission('wo:create') && <button type="button" onClick={openNewRegistration} className="stock-movement-tool-button mobile-primary-tool" title="Order Kerja Baru" aria-label="Order Kerja Baru"><Plus size={20} /></button>}
          <button type="button" className="stock-movement-tool-button mobile-primary-tool mobile-more-tool" title="Alat lainnya" aria-label="Alat lainnya" aria-expanded={showMobileTools} onClick={() => setShowMobileTools(open => !open)}><MoreHorizontal size={20} /></button>
          <button type="button" onClick={() => void handleRefresh()} disabled={isLoading} className="stock-movement-tool-button" title="Muat ulang Order Kerja" aria-label="Muat ulang Order Kerja">
            <RefreshCw size={18} className={isLoading ? 'animate-spin' : undefined} />
          </button>
        </>}
        tools={<>
          <button type="button" className="stock-movement-tool-button" title="Unduh daftar Order Kerja" aria-label="Unduh daftar Order Kerja"><Download size={18} /></button>
          <details data-wo-action-menu className="relative" onToggle={handleActionMenuToggle} onBlur={handleActionMenuBlur} onKeyDown={handleActionMenuKeyDown}>
            <summary aria-label="Cetak Order Kerja" title="Cetak Order Kerja" className="stock-movement-tool-button cursor-pointer list-none"><Printer size={18} /></summary>
            <div onClick={closeActionMenuAfterChoice} className="absolute right-0 z-50 max-h-64 w-72 overflow-auto rounded border bg-white py-1 text-sm shadow-lg">
              {desktopWOs.map(wo => <button type="button" key={wo.id} onClick={() => printWorkOrder(wo)} className="block w-full px-3 py-2 text-left hover:bg-blue-50">{wo.woNumber} · {wo.customerName}</button>)}
              {!desktopWOs.length && <p className="px-3 py-2 text-gray-500">Tidak ada WO untuk dicetak.</p>}
            </div>
          </details>
          {columnPicker}
        </>}
      />
    </div>
  );
}
