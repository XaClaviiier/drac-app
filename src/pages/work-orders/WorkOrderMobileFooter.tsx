import type { Dispatch, FormEvent, RefObject, SetStateAction } from 'react';
import { FileText, Save } from 'lucide-react';
import { validBillingTotal } from '../../lib/billingTreatment';
import type { Permission, WOStatus, WorkOrder, WorkOrderService } from '../../types';
import type { WorkOrderEditorForm } from './workOrderEditorTypes';

export interface WorkOrderMobileFooterProps {
  editingWO: WorkOrder | null;
  formData: Pick<WorkOrderEditorForm, 'services' | 'billingTreatment'>;
  totalServices: number;
  isPackageMemberService: (service: WorkOrderService) => boolean;
  workOrderViewOnly: boolean;
  canEditWorkOrderInActiveBranch: (wo: WorkOrder) => boolean;
  hasPermission: (perm: Permission) => boolean;
  mobileProcessMenuOpen: boolean;
  setMobileProcessMenuOpen: Dispatch<SetStateAction<boolean>>;
  requestCloseEditor: () => Promise<boolean>;
  requestStartProcessing: (wo: WorkOrder, useEditorDraft?: boolean) => void;
  requestStatusChange: (wo: WorkOrder, next: WOStatus) => void;
  openCompletionModal: (wo: WorkOrder) => void;
  handleOpenInvoiceFromEditor: (wo: WorkOrder) => void;
  handleReopenCompletedWorkOrder: (wo: WorkOrder) => Promise<void>;
  setLostSalesFollowUp: Dispatch<SetStateAction<WorkOrder | null>>;
  diagnosisMode: boolean;
  diagnosisSubmitAction: RefObject<'save' | 'process' | 'invoice' | 'lost'>;
  handleSubmit: (e?: FormEvent<HTMLFormElement>) => Promise<void>;
  infoPanelLocked: boolean;
  editorHasUnsavedChanges: boolean;
  isAutoRegistering: boolean;
}

/** Footer aksi mobile editor WO: ringkasan estimasi, menu Proses, dan tombol simpan/register. */
export default function WorkOrderMobileFooter({
  editingWO, formData, totalServices, isPackageMemberService, workOrderViewOnly, canEditWorkOrderInActiveBranch, hasPermission, mobileProcessMenuOpen, setMobileProcessMenuOpen, requestCloseEditor, requestStartProcessing, requestStatusChange, openCompletionModal, handleOpenInvoiceFromEditor, handleReopenCompletedWorkOrder, setLostSalesFollowUp, diagnosisMode, diagnosisSubmitAction, handleSubmit, infoPanelLocked, editorHasUnsavedChanges, isAutoRegistering,
}: WorkOrderMobileFooterProps) {
  const showProcess = Boolean(editingWO && !workOrderViewOnly && canEditWorkOrderInActiveBranch(editingWO) && !editingWO.invoiceId && (editingWO.status === 'Register' || editingWO.status === 'Proses' || editingWO.status === 'Selesai' || (editingWO.status === 'Closed' && !editingWO.continuedToWoId && hasPermission('wo:create')) || diagnosisMode));
  const canStart = formData.services.length > 0 && validBillingTotal(totalServices, formData.billingTreatment);
  // Satu aksi utama yang langsung terlihat sesuai status; sisanya tetap di menu Proses.
  const primary = !showProcess || !editingWO || diagnosisMode ? null
    : editingWO.status === 'Register' ? { label: 'Dikerjakan', tone: 'bg-blue-600 hover:bg-blue-700', disabled: !canStart, run: () => requestStartProcessing(editingWO, true) }
    : editingWO.status === 'Proses' ? { label: 'Tandai Selesai', tone: 'bg-emerald-600 hover:bg-emerald-700', disabled: false, run: () => openCompletionModal(editingWO) }
    : editingWO.status === 'Selesai' && hasPermission('invoice:create') ? { label: 'Buat Faktur', tone: 'bg-emerald-600 hover:bg-emerald-700', disabled: false, run: () => handleOpenInvoiceFromEditor(editingWO) }
    : null;
  const summary = (
    <div data-wo-mobile-summary className="mr-auto min-w-0 leading-tight">
      <span className="block text-xs font-medium text-gray-500">{formData.services.filter(service => !isPackageMemberService(service)).length} item</span>
      <strong className="block truncate text-sm font-bold tabular-nums text-blue-700">Rp {totalServices.toLocaleString('id-ID')}</strong>
    </div>
  );
  return (
    <div data-wo-mobile-footer className="relative z-40 flex flex-shrink-0 flex-col gap-2 border-t border-gray-200 bg-white px-3 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.6rem)] shadow-[0_-8px_20px_rgba(15,23,42,0.08)] sm:px-6 lg:hidden">
      {primary && <div className="flex items-center gap-2">
        {summary}
        <button type="button" data-wo-mobile-primary disabled={primary.disabled} title={primary.disabled ? 'Tambahkan layanan dengan estimasi lebih dari Rp0' : undefined} onClick={primary.run} className={`inline-flex h-11 min-w-0 flex-1 items-center justify-center rounded-lg px-4 text-sm font-semibold text-white transition-colors disabled:bg-gray-300 ${primary.tone}`}>{primary.label}</button>
      </div>}
      <div className="flex items-center justify-end gap-2">
      {!primary && summary}
      <button
        type="button"
        onClick={() => { void requestCloseEditor(); }}
        className="h-11 rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 sm:px-5 sm:text-sm"
      >
        {editingWO ? 'Tutup' : 'Batal'}
      </button>
      {editingWO && !workOrderViewOnly && canEditWorkOrderInActiveBranch(editingWO) && !editingWO.invoiceId && (editingWO.status === 'Register' || editingWO.status === 'Proses' || editingWO.status === 'Selesai' || (editingWO.status === 'Closed' && !editingWO.continuedToWoId && hasPermission('wo:create')) || diagnosisMode) && (
        <div className="relative">
          <button
            data-wo-mobile-process
            type="button"
            aria-expanded={mobileProcessMenuOpen}
            onClick={() => setMobileProcessMenuOpen(open => !open)}
            className="inline-flex h-11 items-center justify-center gap-1 rounded-lg border border-blue-600 bg-white px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 sm:px-5 sm:text-sm"
          >
            Proses <span aria-hidden="true">⌃</span>
          </button>
          {mobileProcessMenuOpen && (
            <>
              <button type="button" aria-label="Tutup menu proses" onClick={() => setMobileProcessMenuOpen(false)} className="fixed inset-0 z-40 cursor-default" />
              <div className="absolute bottom-full right-0 z-50 mb-2 w-60 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 text-sm shadow-2xl">
                {editingWO.status === 'Register' && <>
                  {formData.services.length > 0 && validBillingTotal(totalServices, formData.billingTreatment) ? (
                    <button type="button" onClick={() => { setMobileProcessMenuOpen(false); requestStartProcessing(editingWO, true); }} className="block w-full min-h-11 px-3 py-2.5 text-left text-gray-700 hover:bg-blue-50 hover:text-blue-700">Dikerjakan</button>
                  ) : (
                    <button type="button" disabled title="Tambahkan layanan dengan estimasi lebih dari Rp0" className="block w-full cursor-not-allowed min-h-11 px-3 py-2.5 text-left text-gray-300">Dikerjakan</button>
                  )}
                  <button type="button" onClick={() => { setMobileProcessMenuOpen(false); requestStatusChange(editingWO, 'Closed'); }} className="block w-full min-h-11 px-3 py-2.5 text-left font-medium text-rose-600 hover:bg-rose-50">Batalkan / Lost Sales</button>
                </>}
                {editingWO.status === 'Proses' && <>
                  <button type="button" onClick={() => { setMobileProcessMenuOpen(false); openCompletionModal(editingWO); }} className="block w-full min-h-11 px-3 py-2.5 text-left text-emerald-700 hover:bg-emerald-50">Tandai Selesai</button>
                  <button type="button" onClick={() => { setMobileProcessMenuOpen(false); requestStatusChange(editingWO, 'Closed'); }} className="block w-full min-h-11 px-3 py-2.5 text-left font-medium text-rose-600 hover:bg-rose-50">Batalkan Pekerjaan / Lost Sales</button>
                </>}
                {editingWO.status === 'Selesai' && <>
                  {hasPermission('invoice:create') && <button type="button" onClick={() => { setMobileProcessMenuOpen(false); handleOpenInvoiceFromEditor(editingWO); }} className="block w-full min-h-11 px-3 py-2.5 text-left text-emerald-700 hover:bg-emerald-50">Buat Faktur</button>}
                  <button type="button" onClick={() => { setMobileProcessMenuOpen(false); handleReopenCompletedWorkOrder(editingWO); }} className="block w-full min-h-11 px-3 py-2.5 text-left text-blue-700 hover:bg-blue-50">Kembali ke Dikerjakan</button>
                  <button type="button" onClick={() => { setMobileProcessMenuOpen(false); requestStatusChange(editingWO, 'Closed'); }} className="block w-full min-h-11 px-3 py-2.5 text-left font-medium text-rose-600 hover:bg-rose-50">Batalkan / Lost Sales</button>
                </>}
                {editingWO.status === 'Closed' && !editingWO.continuedToWoId && hasPermission('wo:create') && <button type="button" onClick={() => { setMobileProcessMenuOpen(false); setLostSalesFollowUp(editingWO); }} className="block w-full min-h-11 px-3 py-2.5 text-left font-medium text-blue-700 hover:bg-blue-50">Tindak Lanjut Lost Sales</button>}
                {diagnosisMode && hasPermission('invoice:create') && <button type="button" onClick={() => { setMobileProcessMenuOpen(false); diagnosisSubmitAction.current = 'invoice'; void handleSubmit(); }} className="block w-full border-t border-gray-100 min-h-11 px-3 py-2.5 text-left font-semibold text-green-700 hover:bg-green-50">Selesai &amp; Tagihkan</button>}
              </div>
            </>
          )}
        </div>
      )}
      <button
        data-wo-mobile-save
        type="submit"
        form="work-order-entry-form"
        disabled={infoPanelLocked
          || Boolean(editingWO && (Boolean(editingWO.invoiceId) || !editorHasUnsavedChanges))
          || (!editingWO ? isAutoRegistering : false)}
        onClick={() => {
          diagnosisSubmitAction.current = 'save';
        }}
        className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white shadow-lg shadow-blue-600/20 transition-colors hover:bg-blue-700 disabled:bg-gray-300 sm:gap-2 sm:px-5 sm:text-sm"
      >
        {editingWO ? <Save className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
        {diagnosisMode
          ? 'Simpan Diagnosa & Tutup'
          : editingWO
            ? 'Simpan & Tutup'
            : isAutoRegistering ? 'Meregister...' : 'Register'}
      </button>
      </div>
    </div>
  );
}
