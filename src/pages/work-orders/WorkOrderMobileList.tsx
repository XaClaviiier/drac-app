import { AlertTriangle, CircleAlert, Edit, Eye, Trash2, Wrench } from 'lucide-react';
import WorkOrderPaidStamp from '../../components/WorkOrderPaidStamp';
import { formatAuditTime, formatBusinessDate } from '../../lib/format';
import type { WorkOrderAttentionItem } from '../../lib/workOrderAttention';
import { isLostSalesStatus, isTransferredWorkOrder, workOrderDocumentStatus } from '../../lib/workOrderStatus';
import type { Branch, Permission, SalesInvoice, WorkOrder } from '../../types';
import { isDeletableWorkOrderStatus, WorkOrderCustomerVehicleIdentity, WorkOrderEstimateAmount, WorkOrderOriginalReceipt } from './workOrderListParts';

type CustomerIdentity = { title: string; picName: string; phone: string; driverName: string; driverPhone: string; showPic: boolean };
type WorkOrderAction = (wo: WorkOrder) => unknown;

export interface WorkOrderListSharedProps {
  workOrders: WorkOrder[];
  data: { branches: Pick<Branch, 'id' | 'name'>[]; invoices: SalesInvoice[] };
  statusColors: Record<string, string>;
  attentionByWorkOrderId: ReadonlyMap<string, Pick<WorkOrderAttentionItem, 'kind' | 'severity' | 'label' | 'description' | 'invoice'>>;
  customerIdentityForWO: (wo: WorkOrder) => CustomerIdentity;
  hasPermission: (permission: Permission) => boolean;
  canShowAdminRowActions: boolean;
  canEditWorkOrderInActiveBranch: (wo: WorkOrder) => boolean;
  openWorkOrderStandard: WorkOrderAction;
  handleOpenModal: WorkOrderAction;
  handleDelete: WorkOrderAction;
  /** Mengisi nomor nota fisik faktur langsung dari daftar. Kosong bila pengguna tidak boleh mengedit faktur. */
  saveInvoiceReceipt?: (invoiceId: string, manualReceiptNumber: string) => Promise<void>;
}

/** Ringkasan WO di HP: padat, urutan informasi mengikuti alur operasional. */
export default function WorkOrderMobileList({
  workOrders, data, statusColors, attentionByWorkOrderId, customerIdentityForWO, hasPermission, canShowAdminRowActions,
  canEditWorkOrderInActiveBranch, openWorkOrderStandard, handleOpenModal, handleDelete, saveInvoiceReceipt,
}: WorkOrderListSharedProps) {
  return (
    <div className="space-y-2 px-2 pb-3 pt-2 lg:hidden">
      {workOrders.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white px-4 py-10 text-center shadow-sm">
          <Wrench className="mx-auto mb-2 h-9 w-9 text-gray-300" />
          <p className="font-semibold text-gray-900">Tidak ada order kerja</p>
          <p className="mt-1 text-xs text-gray-500">Ubah filter atau tekan + untuk membuat Order Kerja baru.</p>
        </div>
      ) : workOrders.map(wo => {
        const serviceNames = wo.services.map(service => service.name);
        const branchName = data.branches.find(branch => branch.id === wo.branchId)?.name.replace('CABANG ', '') || wo.branchId;
        return (
          <article key={`compact-${wo.id}`} className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            <button type="button" onClick={() => openWorkOrderStandard(wo)} className="block w-full px-3 pb-2.5 pt-3 text-left">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2"><span className="truncate font-mono text-sm font-bold text-blue-700">{wo.woNumber}</span></div>
                  <p className="mt-0.5 whitespace-nowrap text-[11px] text-gray-500">{formatBusinessDate(wo.date)}{wo.transactionTime ? ` · ${wo.transactionTime.slice(0, 5)}` : ''}</p>
                </div>
                <div className="flex flex-shrink-0 items-center gap-1.5">
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${isTransferredWorkOrder(wo) ? 'bg-violet-100 text-violet-800' : statusColors[wo.status] || 'bg-gray-100 text-gray-700'}`}>{workOrderDocumentStatus(wo)}</span>
                  <WorkOrderPaidStamp wo={wo} invoices={data.invoices} />
                </div>
              </div>
              <WorkOrderCustomerVehicleIdentity
                className="mt-1"
                customerName={customerIdentityForWO(wo).title}
                phone={`${customerIdentityForWO(wo).showPic ? `PIC: ${customerIdentityForWO(wo).picName} · ` : ''}${customerIdentityForWO(wo).phone}`}
                plateNumber={wo.plateNumber}
                vehicleInfo={wo.vehicleInfo}
                driverName={customerIdentityForWO(wo).driverName}
                driverPhone={customerIdentityForWO(wo).driverPhone}
              />
              {wo.description && <p className="mt-1 line-clamp-2 text-xs text-gray-600"><span className="font-semibold text-gray-700">Keluhan:</span> {wo.description}</p>}
              <p className="mt-1 truncate text-xs text-gray-500">
                <span className="font-semibold text-gray-700">Layanan:</span>{' '}
                {serviceNames.length ? `${serviceNames.slice(0, 2).join(', ')}${serviceNames.length > 2 ? ` +${serviceNames.length - 2}` : ''}` : 'Belum ada layanan'}
              </p>
              {wo.status === 'Proses' && wo.estimatedCompletionAt && (
                <p data-wo-estimated-deadline className="mt-1 text-xs font-semibold text-blue-700">
                  Target selesai {formatAuditTime(wo.estimatedCompletionAt)}
                </p>
              )}
              <div className="mt-2 flex min-h-6 items-center border-t border-gray-100 pt-1.5 text-xs">
                {attentionByWorkOrderId.has(wo.id) ? (
                  <span data-wo-attention-label className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${attentionByWorkOrderId.get(wo.id)?.severity === 'critical' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`} title={attentionByWorkOrderId.get(wo.id)?.description}>
                    {['register', 'process'].includes(attentionByWorkOrderId.get(wo.id)?.kind || '') ? <CircleAlert className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                    {attentionByWorkOrderId.get(wo.id)?.label}
                  </span>
                ) : <span className="text-gray-400">Status: {workOrderDocumentStatus(wo)}</span>}
              </div>
            </button>
            <div className="flex items-center gap-1.5 border-t border-gray-100 bg-gray-50 px-3 py-2">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold text-gray-400">{branchName}</span>
              {wo.invoiceId && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Faktur {wo.invoiceNumber || 'tersedia'}</span>}
              <WorkOrderOriginalReceipt wo={wo} invoices={data.invoices} onSaveReceipt={saveInvoiceReceipt} />
              </div>
              <span className="shrink-0 text-xs">
                <WorkOrderEstimateAmount amount={wo.total} isLostSales={isLostSalesStatus(wo.status)} />
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
              <button type="button" onClick={() => openWorkOrderStandard(wo)} className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600" aria-label={`Buka ${wo.woNumber}`}><Eye className="h-4 w-4" /></button>
              {canShowAdminRowActions && canEditWorkOrderInActiveBranch(wo) && !wo.invoiceId && (
                <button type="button" onClick={() => handleOpenModal(wo)} className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-blue-200 bg-white text-blue-600" aria-label={`Edit ${wo.woNumber}`}><Edit className="h-4 w-4" /></button>
              )}
              {canShowAdminRowActions && hasPermission('wo:delete') && isDeletableWorkOrderStatus(wo.status) && !wo.invoiceId && (
                <button type="button" onClick={() => void handleDelete(wo)} className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-red-200 bg-white text-red-600" aria-label={`Hapus ${wo.woNumber}`}><Trash2 className="h-4 w-4" /></button>
              )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
