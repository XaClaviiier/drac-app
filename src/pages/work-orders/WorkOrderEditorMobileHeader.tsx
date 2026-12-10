import { Lightbulb, ListPlus, Printer, X } from 'lucide-react';
import { ui } from '../../components/ui/interfaceStandards';
import { isTransferredWorkOrder, workOrderDocumentStatus } from '../../lib/workOrderStatus';
import type { Branch, WorkOrder } from '../../types';
import type { WorkOrderEditorForm } from './workOrderEditorTypes';

export interface WorkOrderEditorMobileHeaderProps {
  editingWO: WorkOrder | null;
  diagnosisMode: boolean;
  formData: Pick<WorkOrderEditorForm, 'technicianName'>;
  data: { branches: Pick<Branch, 'id' | 'name'>[] };
  resolveBranchId: () => string;
  selectedBranchLabel: string;
  statusLabel: (status: string) => string;
  statusLampColors: Record<string, string>;
  requestCloseEditor: () => Promise<boolean>;
  printEditorWorkOrder: () => void;
}

/** Header editor WO versi HP: identitas dokumen, konteks cabang/teknisi, dan bilah tab anak dengan tombol cetak/bantuan. */
export default function WorkOrderEditorMobileHeader({
  editingWO, diagnosisMode, formData, data, resolveBranchId, selectedBranchLabel, statusLabel, statusLampColors, requestCloseEditor, printEditorWorkOrder,
}: WorkOrderEditorMobileHeaderProps) {
  return (
    <>
      <div className="z-30 flex flex-shrink-0 items-start justify-between border-b border-gray-200 bg-white px-3 py-2.5 sm:rounded-t-xl sm:px-6 sm:py-4 lg:hidden">
        <div data-wo-mobile-identity className="min-w-0 pr-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h3 className="break-words text-base font-bold leading-tight text-gray-900 sm:text-lg">
              {diagnosisMode && editingWO ? `DIAGNOSA ${editingWO.woNumber}` : editingWO ? editingWO.woNumber : 'Register Baru'}
            </h3>
            {editingWO && <span data-wo-mobile-status-lamp className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${isTransferredWorkOrder(editingWO) ? 'bg-violet-100 text-violet-700' : statusLabel(editingWO.status) === 'Lost Sales' ? 'bg-rose-100 text-rose-700' : editingWO.status === 'Selesai' ? 'bg-emerald-100 text-emerald-700' : editingWO.status === 'Proses' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-700'}`}><span aria-hidden="true" className={`h-2 w-2 rounded-full ${statusLampColors[editingWO.status] || 'bg-slate-400'}`} />{workOrderDocumentStatus(editingWO)}</span>}
          </div>
          <p data-wo-mobile-context className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 text-[11px] leading-tight text-gray-500 sm:text-sm">
            <span>{data.branches.find(branch => branch.id === (editingWO?.branchId || resolveBranchId()))?.name || selectedBranchLabel}</span>
            {editingWO && <><span aria-hidden="true">•</span><span>{editingWO.technicianName || formData.technicianName || 'Teknisi belum dipilih'}</span></>}
          </p>
        </div>
        <button
          onClick={() => { void requestCloseEditor(); }}
          aria-label="Tutup editor Order Kerja"
          className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-lg transition-colors hover:bg-gray-100"
        >
          <X className="w-5 h-5 text-gray-500" />
        </button>
      </div>
      
      <div className={`${ui.childBar} !static !z-20 lg:!hidden`}>
        <button type="button" onClick={requestCloseEditor} className={ui.childListTab} title="Daftar Order Kerja" aria-label="Kembali ke daftar Order Kerja">
          <ListPlus className="h-5 w-5" />
        </button>
        <button type="button" className={`${ui.childTabActive} min-w-0 max-w-[260px] gap-2 px-5 text-sm`}>
          {diagnosisMode && editingWO ? 'Diagnosa' : editingWO ? 'Rincian WO' : 'Data Baru'}
          <X className="ml-1 h-4 w-4 flex-shrink-0" onClick={(event) => { event.stopPropagation(); requestCloseEditor(); }} />
        </button>
        <div className="ml-auto flex h-10 items-center border-b-0 px-2">
          <button type="button" title="Cetak Order Kerja" aria-label="Cetak Order Kerja" onClick={printEditorWorkOrder} className="mr-2 grid h-8 w-10 place-items-center rounded border bg-white text-gray-700"><Printer className="h-4 w-4" /></button>
          <button type="button" onClick={() => window.open('/help?article=alur-order-kerja', '_blank')} className="flex h-8 w-10 items-center justify-center rounded bg-amber-500 text-white" title="Panduan Order Kerja" aria-label="Panduan Order Kerja"><Lightbulb className="h-4 w-4" /></button>
        </div>
      </div>
    </>
  );
}
