import { useState } from 'react';
import { ClipboardCopy, FileText, Lightbulb, ListPlus, Printer, Share2, X } from 'lucide-react';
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
  printEditorQuotation: () => void;
  shareWorkOrderToWhatsApp: (wo: WorkOrder) => void;
  copyWorkOrder: (wo: WorkOrder) => Promise<void>;
}

/** Header editor WO versi HP: identitas dokumen, konteks cabang/teknisi, dan bilah tab anak dengan tombol cetak/bantuan. */
export default function WorkOrderEditorMobileHeader({
  editingWO, diagnosisMode, formData, data, resolveBranchId, selectedBranchLabel, statusLabel, statusLampColors, requestCloseEditor, printEditorWorkOrder, printEditorQuotation, shareWorkOrderToWhatsApp, copyWorkOrder,
}: WorkOrderEditorMobileHeaderProps) {
  const [shareOpen, setShareOpen] = useState(false);
  const choose = (action: () => void) => () => { setShareOpen(false); action(); };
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
          <p data-wo-mobile-context className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs leading-tight text-gray-500 sm:text-sm">
            <span>{data.branches.find(branch => branch.id === (editingWO?.branchId || resolveBranchId()))?.name || selectedBranchLabel}</span>
            {editingWO && <><span aria-hidden="true">•</span><span>{editingWO.technicianName || formData.technicianName || 'Teknisi belum dipilih'}</span></>}
          </p>
        </div>
        <button
          onClick={() => { void requestCloseEditor(); }}
          aria-label="Tutup editor Order Kerja"
          className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-lg transition-colors hover:bg-gray-100"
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
        <div className="ml-auto flex h-11 items-center border-b-0 px-2">
          <div className="relative mr-2">
            <button type="button" title="Cetak dan bagikan" aria-label="Cetak dan bagikan" aria-expanded={shareOpen} onClick={() => setShareOpen(open => !open)} className="grid h-11 w-11 place-items-center rounded border bg-white text-gray-700"><Printer className="h-4 w-4" /></button>
            {shareOpen && <>
              <button type="button" aria-label="Tutup menu cetak" onClick={() => setShareOpen(false)} className="fixed inset-0 z-40 cursor-default" />
              <div role="menu" className="absolute right-0 top-full z-50 mt-1 w-60 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 text-sm shadow-xl">
                <button type="button" role="menuitem" onClick={choose(printEditorWorkOrder)} className="flex min-h-11 w-full items-center gap-3 px-3 text-left text-gray-800 hover:bg-blue-50"><Printer className="h-4 w-4 text-gray-500" />Cetak Order Kerja</button>
                <button type="button" role="menuitem" onClick={choose(printEditorQuotation)} className="flex min-h-11 w-full items-center gap-3 px-3 text-left text-gray-800 hover:bg-blue-50"><FileText className="h-4 w-4 text-gray-500" />Cetak Estimasi</button>
                {editingWO && <button type="button" role="menuitem" onClick={choose(() => shareWorkOrderToWhatsApp(editingWO))} className="flex min-h-11 w-full items-center gap-3 px-3 text-left text-gray-800 hover:bg-blue-50"><Share2 className="h-4 w-4 text-gray-500" />Bagikan lewat WhatsApp</button>}
                {editingWO && <button type="button" role="menuitem" onClick={choose(() => { void copyWorkOrder(editingWO); })} className="flex min-h-11 w-full items-center gap-3 px-3 text-left text-gray-800 hover:bg-blue-50"><ClipboardCopy className="h-4 w-4 text-gray-500" />Salin ringkasan WO</button>}
              </div>
            </>}
          </div>
          <button type="button" onClick={() => window.open('/help?article=alur-order-kerja', '_blank')} className="flex h-11 w-11 items-center justify-center rounded bg-amber-500 text-white" title="Panduan Order Kerja" aria-label="Panduan Order Kerja"><Lightbulb className="h-4 w-4" /></button>
        </div>
      </div>
    </>
  );
}
