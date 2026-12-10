import type { Dispatch, SetStateAction } from 'react';
import ComplaintMultiSelect from '../../components/ComplaintMultiSelect';
import { ui } from '../../components/ui/interfaceStandards';
import { validBillingTotal } from '../../lib/billingTreatment';
import { isTransferredWorkOrder, workOrderDocumentStatus } from '../../lib/workOrderStatus';
import type { Permission, WOStatus, WorkOrder } from '../../types';
import { closeActionMenuAfterChoice, handleActionMenuBlur, handleActionMenuKeyDown, handleActionMenuToggle } from './actionMenu';
import type { WorkOrderEditorForm } from './workOrderEditorTypes';

export interface WorkOrderComplaintActionsProps {
  editingWO: WorkOrder | null;
  workOrderViewOnly: boolean;
  canEditWorkOrderInActiveBranch: (wo: WorkOrder) => boolean;
  hasPermission: (perm: Permission) => boolean;
  formData: Pick<WorkOrderEditorForm, 'description' | 'services' | 'billingTreatment'>;
  setFormData: Dispatch<SetStateAction<WorkOrderEditorForm>>;
  totalServices: number;
  complaintTemplates: string[];
  openComplaintEditor: () => void;
  statusColors: Record<string, string>;
  statusLampColors: Record<string, string>;
  requestStartProcessing: (wo: WorkOrder, useEditorDraft?: boolean) => void;
  requestStatusChange: (wo: WorkOrder, next: WOStatus) => void;
  openCompletionModal: (wo: WorkOrder) => void;
  handleOpenInvoiceFromEditor: (wo: WorkOrder) => void;
  handleReopenCompletedWorkOrder: (wo: WorkOrder) => Promise<void>;
  setLostSalesFollowUp: Dispatch<SetStateAction<WorkOrder | null>>;
}

/** Keluhan customer dan aksi Proses/lampu status desktop di baris kedua editor WO. Fragment agar tetap menjadi anak langsung grid. */
export default function WorkOrderComplaintActions({
  editingWO, workOrderViewOnly, canEditWorkOrderInActiveBranch, hasPermission, formData, setFormData, totalServices, complaintTemplates, openComplaintEditor, statusColors, statusLampColors, requestStartProcessing, requestStatusChange, openCompletionModal, handleOpenInvoiceFromEditor, handleReopenCompletedWorkOrder, setLostSalesFollowUp,
}: WorkOrderComplaintActionsProps) {
  return (
    <>
      <label className="self-center text-sm font-medium text-gray-700 lg:col-start-1 lg:row-start-2">
        Keluhan customer <span className="text-red-500">*</span>
      </label>
      <div className="lg:col-span-2 lg:col-start-2 lg:row-start-2">
        <ComplaintMultiSelect
          value={formData.description}
          options={complaintTemplates}
          onChange={description => setFormData(previous => ({ ...previous, description }))}
          onEditOptions={openComplaintEditor}
        />
      </div>
      <div data-wo-inline-actions className="hidden items-center justify-end gap-1.5 lg:col-span-3 lg:col-start-5 lg:row-start-2 lg:flex">
        {editingWO && !workOrderViewOnly && canEditWorkOrderInActiveBranch(editingWO) && (editingWO.status === 'Register' || editingWO.status === 'Proses' || (editingWO.status === 'Selesai' && !editingWO.invoiceId) || (editingWO.status === 'Closed' && !editingWO.continuedToWoId && hasPermission('wo:create'))) ? <details data-wo-action-menu className="group relative" onToggle={handleActionMenuToggle} onBlur={handleActionMenuBlur} onKeyDown={handleActionMenuKeyDown}>
          <summary className={`${ui.documentAction} cursor-pointer list-none`}>
            Proses <span className="text-xs transition-transform group-open:rotate-180">⌄</span>
          </summary>
          <div onClick={closeActionMenuAfterChoice} className="absolute right-0 z-50 mt-1 w-64 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-xl">
            {editingWO.status === 'Register' && <><button type="button" disabled={!formData.services.length || !validBillingTotal(totalServices, formData.billingTreatment)} onClick={() => requestStartProcessing(editingWO, true)} className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:text-gray-300">Mulai Dikerjakan</button><button type="button" onClick={() => requestStatusChange(editingWO, 'Closed')} className="block w-full px-3 py-2 text-left text-sm font-medium text-rose-600 hover:bg-rose-50">Batalkan / Lost Sales</button></>}
            {editingWO.status === 'Proses' && <><button type="button" onClick={() => openCompletionModal(editingWO)} className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-green-50 hover:text-green-700">Tandai Selesai</button><button type="button" onClick={() => requestStatusChange(editingWO, 'Closed')} className="block w-full px-3 py-2 text-left text-sm font-medium text-rose-600 hover:bg-rose-50">Batalkan Pekerjaan / Lost Sales</button></>}
            {editingWO.status === 'Selesai' && !editingWO.invoiceId && <>{hasPermission('invoice:create') && <button type="button" onClick={() => handleOpenInvoiceFromEditor(editingWO)} className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-green-50 hover:text-green-700">Buat Faktur</button>}<button type="button" onClick={() => handleReopenCompletedWorkOrder(editingWO)} className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-700">Kembali ke Dikerjakan</button><button type="button" onClick={() => requestStatusChange(editingWO, 'Closed')} className="block w-full px-3 py-2 text-left text-sm font-medium text-rose-600 hover:bg-rose-50">Batalkan / Lost Sales</button></>}
            {editingWO.status === 'Closed' && !editingWO.continuedToWoId && hasPermission('wo:create') && <button type="button" onClick={() => setLostSalesFollowUp(editingWO)} className="block w-full px-3 py-2 text-left text-sm font-medium text-blue-700 hover:bg-blue-50">Tindak Lanjut Lost Sales</button>}
          </div>
        </details> : !editingWO ? <button type="button" disabled title="Register WO terlebih dahulu" className={ui.documentAction}>Proses <span className="text-xs">⌄</span></button> : null}
        {editingWO && <span data-wo-status-lamp title={`Status WO: ${workOrderDocumentStatus(editingWO)}`} className={`inline-flex h-9 min-w-[104px] items-center justify-center gap-2 rounded-md border px-3 text-xs font-semibold ${isTransferredWorkOrder(editingWO) ? 'border-violet-200 bg-violet-100 text-violet-800' : statusColors[editingWO.status] || statusColors.Register}`}><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full shadow-[0_0_0_3px_rgba(255,255,255,0.8)] ${statusLampColors[editingWO.status] || 'bg-slate-400'}`} />{workOrderDocumentStatus(editingWO)}</span>}
      </div>
    </>
  );
}
