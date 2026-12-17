import type { Dispatch, SetStateAction } from 'react';
import BillingTreatmentSelect from '../../components/BillingTreatmentSelect';
import DocumentTotals from '../../components/document/DocumentTotals';
import type { WorkOrder } from '../../types';
import type { WorkOrderEditorForm } from './workOrderEditorTypes';

export interface WorkOrderSummaryFooterProps {
  editingWO: WorkOrder | null;
  formData: WorkOrderEditorForm;
  setFormData: Dispatch<SetStateAction<WorkOrderEditorForm>>;
  serviceEditorReadOnly: boolean;
  totalServices: number;
}

/** Kaki tab Rincian editor WO: Keterangan WO / Estimasi, perlakuan tagihan, dan total. */
export default function WorkOrderSummaryFooter({
  editingWO, formData, setFormData, serviceEditorReadOnly, totalServices,
}: WorkOrderSummaryFooterProps) {
  return (
    <div className="mt-2 flex flex-col gap-3 lg:flex-row lg:items-stretch">
    <div className="flex min-w-0 flex-1 flex-col rounded border border-gray-200 bg-gray-50 p-3">
      <label htmlFor="wo-quotation-note" className="mb-1 text-sm font-medium text-gray-700">Keterangan WO / Estimasi</label>
      <textarea id="wo-quotation-note" rows={3} maxLength={2000} value={formData.quotationNote || ''} disabled={serviceEditorReadOnly} onChange={event => setFormData(current => ({ ...current, quotationNote: event.target.value }))} placeholder="Tampil di cetakan Order Kerja / Estimasi" className="min-h-[72px] w-full flex-1 resize-y rounded border border-gray-300 bg-white px-3 py-2 text-sm disabled:bg-gray-100" />
    </div>
    <div className="flex w-full flex-col lg:w-[700px] lg:shrink-0">
    <BillingTreatmentSelect id="wo-billing-treatment" onlyWhenGoodwill value={formData.billingTreatment} disabled={serviceEditorReadOnly || Boolean(editingWO?.invoiceId)} onChange={billingTreatment => setFormData(current => ({ ...current, billingTreatment, services: billingTreatment === 'goodwill' ? current.services.map(service => ({ ...service, price: 0 })) : current.services }))} />
    <DocumentTotals data-wo-total-summary className="ml-auto mt-2 hidden w-full max-w-[700px] sm:grid" subtotal={totalServices} discount={0} total={totalServices} />
    </div>
    </div>
  );
}
