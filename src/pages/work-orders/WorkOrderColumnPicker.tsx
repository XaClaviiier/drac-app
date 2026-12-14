import { SlidersHorizontal, X } from 'lucide-react';
import { COMPACT_WORK_ORDER_COLUMNS, DEFAULT_WORK_ORDER_COLUMNS, WORK_ORDER_COLUMNS, type WorkOrderColumnKey } from './workOrderListColumns';

interface WorkOrderColumnPickerProps {
  open: boolean;
  isColumnVisible: (key: WorkOrderColumnKey) => boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  onToggleColumn: (key: WorkOrderColumnKey) => void;
  onShowColumns: (columns: WorkOrderColumnKey[]) => void;
  onResetLayout: () => void;
}

/** Tombol + panel pilih kolom daftar WO; tertutup saat fokus keluar dari panel. */
export default function WorkOrderColumnPicker({ open, isColumnVisible, onToggleOpen, onClose, onToggleColumn, onShowColumns, onResetLayout }: WorkOrderColumnPickerProps) {
  return (
    <div data-wo-column-picker className="relative flex-shrink-0" tabIndex={-1} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onClose(); }}>
      <button type="button" onClick={onToggleOpen} aria-expanded={open} aria-label="Atur kolom Order Kerja" className="stock-movement-tool-button" title="Pilih kolom">
        <SlidersHorizontal size={18} />
      </button>
      {open && (
        <div className="absolute right-0 top-[calc(100%+6px)] z-30 w-64 rounded-xl border border-gray-200 bg-white p-3 shadow-xl">
          <div className="mb-2 flex items-center justify-between border-b border-gray-100 pb-2"><span className="text-sm font-bold text-gray-800">Kolom Daftar WO</span><button type="button" onClick={onClose} className="p-1 text-gray-400"><X className="h-4 w-4" /></button></div>
          {WORK_ORDER_COLUMNS.map(column => (
            <label key={column.key} className={`flex items-center gap-2 rounded-lg px-2 py-2 text-sm ${column.locked ? 'cursor-not-allowed bg-gray-50 text-gray-500' : 'cursor-pointer hover:bg-blue-50'}`}>
              <input type="checkbox" checked={isColumnVisible(column.key)} disabled={column.locked} onChange={() => onToggleColumn(column.key)} className="h-4 w-4 rounded border-gray-300 text-blue-600" />
              <span>{column.label}</span>
              {column.locked && <span className="ml-auto text-[10px] font-semibold uppercase text-gray-400">Wajib</span>}
            </label>
          ))}
          <div className="mt-3 flex gap-2 border-t border-gray-100 pt-3"><button type="button" onClick={() => onShowColumns(DEFAULT_WORK_ORDER_COLUMNS)} className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700">Semua</button><button type="button" onClick={() => onShowColumns(COMPACT_WORK_ORDER_COLUMNS)} className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50">Ringkas</button></div>
          <button type="button" onClick={onResetLayout} className="mt-2 w-full rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50">Reset Urutan &amp; Lebar</button>
        </div>
      )}
    </div>
  );
}
