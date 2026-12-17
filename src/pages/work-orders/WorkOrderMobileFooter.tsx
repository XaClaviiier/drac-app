import type { Dispatch, FormEvent, RefObject, SetStateAction } from 'react';
import { ChevronUp, FileText, Receipt, Save } from 'lucide-react';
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
  // Setelah WO Selesai dan semua perubahan tersimpan, aksi utama adalah Buat Faktur;
  // selain itu aksi utama tetap menyimpan.
  const canCreateInvoice = Boolean(editingWO && editingWO.status === 'Selesai' && !editingWO.invoiceId && !workOrderViewOnly && canEditWorkOrderInActiveBranch(editingWO) && hasPermission('invoice:create'));
  const invoiceIsPrimary = canCreateInvoice && !editorHasUnsavedChanges;
  const saveButton = (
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
      className={invoiceIsPrimary
        ? 'inline-flex h-11 flex-[1.5] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-gray-300 bg-white px-2 text-[13px] font-semibold text-gray-700 transition-colors hover:bg-gray-50 disabled:border-gray-200 disabled:bg-gray-100 disabled:text-gray-400'
        : 'inline-flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-500 disabled:shadow-none'}
    >
      {!invoiceIsPrimary && (editingWO ? <Save className="h-4 w-4" /> : <FileText className="h-4 w-4" />)}
      {diagnosisMode
        ? 'Simpan Diagnosa & Tutup'
        : editingWO
          ? 'Simpan & Tutup'
          : isAutoRegistering ? 'Meregister...' : 'Register'}
    </button>
  );
  return (
    <div data-wo-mobile-footer className="relative z-40 flex flex-shrink-0 flex-col gap-2 border-t border-gray-200 bg-white px-3 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-[0_-8px_20px_rgba(15,23,42,0.08)] sm:px-6 lg:hidden">
      <div className="flex items-center gap-3">
      <div data-wo-mobile-summary className="min-w-0 leading-tight">
        <span className="block text-[11px] font-medium text-gray-500">{formData.services.filter(service => !isPackageMemberService(service)).length} item</span>
        <strong className="block truncate text-base font-bold tabular-nums text-blue-700">Rp {totalServices.toLocaleString('id-ID')}</strong>
      </div>
      {invoiceIsPrimary && editingWO ? (
        <button
          type="button"
          onClick={() => handleOpenInvoiceFromEditor(editingWO)}
          className="inline-flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700"
        >
          <Receipt className="h-4 w-4" /> Buat Faktur
        </button>
      ) : saveButton}
      </div>
      <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => { void requestCloseEditor(); }}
        className="h-11 flex-1 rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
      >
        {editingWO ? 'Tutup' : 'Batal'}
      </button>
      {editingWO && !workOrderViewOnly && canEditWorkOrderInActiveBranch(editingWO) && !editingWO.invoiceId && (editingWO.status === 'Register' || editingWO.status === 'Proses' || editingWO.status === 'Selesai' || (editingWO.status === 'Closed' && !editingWO.continuedToWoId && hasPermission('wo:create')) || diagnosisMode) && (
        <div className="relative flex-1">
          <button
            data-wo-mobile-process
            type="button"
            aria-expanded={mobileProcessMenuOpen}
            onClick={() => setMobileProcessMenuOpen(open => !open)}
            className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-blue-600 bg-white px-3 text-sm font-semibold text-blue-700 transition-colors hover:bg-blue-50"
          >
            Proses <ChevronUp className={`h-4 w-4 transition-transform ${mobileProcessMenuOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {mobileProcessMenuOpen && (
            <>
              <button type="button" aria-label="Tutup menu proses" onClick={() => setMobileProcessMenuOpen(false)} className="fixed inset-0 z-40 cursor-default" />
              <div className={`absolute bottom-full z-50 mb-2 w-60 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 text-sm shadow-2xl ${invoiceIsPrimary ? 'left-0' : 'right-0'}`}>
                {editingWO.status === 'Register' && <>
                  {formData.services.length > 0 && validBillingTotal(totalServices, formData.billingTreatment) ? (
                    <button type="button" onClick={() => { setMobileProcessMenuOpen(false); requestStartProcessing(editingWO, true); }} className="block w-full px-3 py-2.5 text-left text-gray-700 hover:bg-blue-50 hover:text-blue-700">Dikerjakan</button>
                  ) : (
                    <button type="button" disabled title="Tambahkan layanan dengan estimasi lebih dari Rp0" className="block w-full cursor-not-allowed px-3 py-2.5 text-left text-gray-300">Dikerjakan</button>
                  )}
                  <button type="button" onClick={() => { setMobileProcessMenuOpen(false); requestStatusChange(editingWO, 'Closed'); }} className="block w-full px-3 py-2.5 text-left font-medium text-rose-600 hover:bg-rose-50">Batalkan / Lost Sales</button>
                </>}
                {editingWO.status === 'Proses' && <>
                  <button type="button" onClick={() => { setMobileProcessMenuOpen(false); openCompletionModal(editingWO); }} className="block w-full px-3 py-2.5 text-left text-emerald-700 hover:bg-emerald-50">Tandai Selesai</button>
                  <button type="button" onClick={() => { setMobileProcessMenuOpen(false); requestStatusChange(editingWO, 'Closed'); }} className="block w-full px-3 py-2.5 text-left font-medium text-rose-600 hover:bg-rose-50">Batalkan Pekerjaan / Lost Sales</button>
                </>}
                {editingWO.status === 'Selesai' && <>
                  {hasPermission('invoice:create') && !invoiceIsPrimary && <button type="button" onClick={() => { setMobileProcessMenuOpen(false); handleOpenInvoiceFromEditor(editingWO); }} className="block w-full px-3 py-2.5 text-left text-emerald-700 hover:bg-emerald-50">Buat Faktur</button>}
                  <button type="button" onClick={() => { setMobileProcessMenuOpen(false); handleReopenCompletedWorkOrder(editingWO); }} className="block w-full px-3 py-2.5 text-left text-blue-700 hover:bg-blue-50">Kembali ke Dikerjakan</button>
                  <button type="button" onClick={() => { setMobileProcessMenuOpen(false); requestStatusChange(editingWO, 'Closed'); }} className="block w-full px-3 py-2.5 text-left font-medium text-rose-600 hover:bg-rose-50">Batalkan / Lost Sales</button>
                </>}
                {editingWO.status === 'Closed' && !editingWO.continuedToWoId && hasPermission('wo:create') && <button type="button" onClick={() => { setMobileProcessMenuOpen(false); setLostSalesFollowUp(editingWO); }} className="block w-full px-3 py-2.5 text-left font-medium text-blue-700 hover:bg-blue-50">Tindak Lanjut Lost Sales</button>}
                {diagnosisMode && hasPermission('invoice:create') && <button type="button" onClick={() => { setMobileProcessMenuOpen(false); diagnosisSubmitAction.current = 'invoice'; void handleSubmit(); }} className="block w-full border-t border-gray-100 px-3 py-2.5 text-left font-semibold text-green-700 hover:bg-green-50">Selesai &amp; Tagihkan</button>}
              </div>
            </>
          )}
        </div>
      )}
      {invoiceIsPrimary && saveButton}
      </div>
    </div>
  );
}
