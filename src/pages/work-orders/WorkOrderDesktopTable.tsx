import { AlertTriangle, CircleAlert, Edit, Eye, MessageCircle, Trash2, Wrench } from 'lucide-react';
import { ConfigurableTableHeaderCell, type useConfigurableTable } from '../../components/ConfigurableTable';
import WorkOrderPaidStamp from '../../components/WorkOrderPaidStamp';
import { ui } from '../../components/ui/interfaceStandards';
import { formatAuditTime, formatBusinessDate } from '../../lib/format';
import { isLostSalesStatus, isTransferredWorkOrder, workOrderDocumentStatus } from '../../lib/workOrderStatus';
import type { WorkOrder } from '../../types';
import { WORK_ORDER_COLUMN_WIDTHS, WORK_ORDER_COLUMNS, WORK_ORDER_SORTABLE_COLUMNS, type WorkOrderColumnKey } from './workOrderListColumns';
import { isDeletableWorkOrderStatus, WorkOrderCustomerVehicleIdentity, WorkOrderEstimateAmount, WorkOrderOriginalReceipt } from './workOrderListParts';
import type { WorkOrderListSharedProps } from './WorkOrderMobileList';

export interface WorkOrderDesktopTableProps extends WorkOrderListSharedProps {
  columns: WorkOrderColumnKey[];
  table: Pick<ReturnType<typeof useConfigurableTable<WorkOrderColumnKey>>, 'isDesktop' | 'widths' | 'sort' | 'moveColumn' | 'toggleSort' | 'beginResize' | 'resetWidth'>;
  openCustomerPayments: (invoiceId: string, createPayment: boolean) => unknown;
  handleOpenInvoiceModal: (wo: WorkOrder) => unknown;
  shareWorkOrderToWhatsApp: (wo: WorkOrder) => unknown;
}

/** Tabel daftar WO desktop: kolom dapat dipilih, diurutkan, dipindah, dan diubah lebarnya. */
export default function WorkOrderDesktopTable({
  workOrders, data, statusColors, attentionByWorkOrderId, customerIdentityForWO, hasPermission, canShowAdminRowActions,
  canEditWorkOrderInActiveBranch, openWorkOrderStandard, handleOpenModal, handleDelete,
  columns, table, openCustomerPayments, handleOpenInvoiceModal, shareWorkOrderToWhatsApp, saveInvoiceReceipt,
}: WorkOrderDesktopTableProps) {
  return (
    <>
      {workOrders.length > 0 && (
        <div className={"app-fill-stack " + (`${ui.tableShell} mx-3 mt-0.5 hidden shadow-sm lg:block`)}>
          <div className="app-table-scroll app-table-scroll--fill max-h-[calc(100vh-238px)] overflow-auto">
            <table className="w-full min-w-[1200px] table-fixed text-left" style={{ minWidth: Math.max(1200, columns.reduce((sum, key) => sum + (table.isDesktop ? table.widths[key] : WORK_ORDER_COLUMN_WIDTHS[key]), 0)) }}>
              <colgroup>
                {columns.map(key => <col key={key} style={{ width: table.isDesktop ? table.widths[key] : WORK_ORDER_COLUMN_WIDTHS[key] }} />)}
              </colgroup>
              <thead className="sticky top-0 z-10 bg-blue-800 text-xs uppercase tracking-wide text-white">
                <tr>
                  {columns.map(key => (
                    <ConfigurableTableHeaderCell
                      key={key}
                      columnKey={key}
                      label={key === 'attention' ? '!' : WORK_ORDER_COLUMNS.find(column => column.key === key)?.label || key}
                      sortable={table.isDesktop && WORK_ORDER_SORTABLE_COLUMNS.includes(key)}
                      movable={table.isDesktop && key !== 'actions'}
                      sort={table.sort}
                      align={key === 'total' || key === 'actions' ? 'right' : key === 'attention' ? 'center' : 'left'}
                      stickyRight={key === 'actions'}
                      onMove={table.moveColumn}
                      onSort={table.toggleSort}
                      onResize={table.beginResize}
                      onResetWidth={table.resetWidth}
                    />
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {workOrders.map((wo) => (
                  <tr key={wo.id} className="transition-colors hover:bg-blue-50/50">
                    {columns.map(key => {
                      if (key === 'number') return <td key={key} className="overflow-hidden px-4 py-3">
                      <button type="button" onClick={() => openWorkOrderStandard(wo)} className="text-left">
                        <span className="flex items-center gap-2"><span className="font-mono text-sm font-bold text-blue-700 hover:underline">{wo.woNumber}</span><span className="inline-flex flex-col items-center"><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${isTransferredWorkOrder(wo) ? 'bg-violet-100 text-violet-800' : statusColors[wo.status] || 'bg-gray-100 text-gray-700'}`}>{workOrderDocumentStatus(wo)}</span><WorkOrderPaidStamp wo={wo} invoices={data.invoices} /></span></span>
                        <span className="mt-0.5 block text-xs font-semibold text-gray-500">{data.branches.find(b => b.id === wo.branchId)?.name.replace('CABANG ', '') || wo.branchId}</span>
                        {wo.invoiceId && <span className="mt-0.5 block text-[10px] font-semibold text-emerald-700">Faktur {wo.invoiceNumber || 'tersedia'}</span>}
                      </button>
                      <WorkOrderOriginalReceipt wo={wo} invoices={data.invoices} className="mt-0.5" onSaveReceipt={saveInvoiceReceipt} />
                    </td>;
                      if (key === 'date') return <td key={key} className="overflow-hidden whitespace-nowrap px-4 py-3">
                      <span className="block text-sm text-gray-800">{formatBusinessDate(wo.date)}</span>
                      <span className="mt-0.5 block text-xs text-gray-500">
                        {wo.transactionTime ? wo.transactionTime.slice(0, 5) : '—'}
                      </span>
                      {wo.status === 'Proses' && wo.estimatedCompletionAt && (
                        <span data-wo-estimated-deadline className="mt-1 block text-[10px] font-semibold text-blue-700" title={formatAuditTime(wo.estimatedCompletionAt)}>
                          Target selesai {formatAuditTime(wo.estimatedCompletionAt)}
                        </span>
                      )}
                    </td>;
                      if (key === 'attention') return <td key={key} className="overflow-hidden px-2 py-3 text-center">
                      {attentionByWorkOrderId.has(wo.id) && (
                        <button
                          type="button"
                          onClick={() => {
                            const attention = attentionByWorkOrderId.get(wo.id);
                            if (attention?.kind === 'payment' && attention.invoice) openCustomerPayments(attention.invoice.id, true);
                            else if (attention?.kind === 'invoice' && hasPermission('invoice:create')) handleOpenInvoiceModal(wo);
                            else openWorkOrderStandard(wo);
                          }}
                          className={`inline-flex min-h-8 max-w-full items-center justify-center gap-1.5 rounded px-2 py-1 text-[10px] font-bold leading-tight ${attentionByWorkOrderId.get(wo.id)?.severity === 'critical' ? 'bg-red-50 text-red-700 hover:bg-red-100' : 'bg-amber-50 text-amber-700 hover:bg-amber-100'}`}
                          title={`${attentionByWorkOrderId.get(wo.id)?.label}: ${attentionByWorkOrderId.get(wo.id)?.description}`}
                          aria-label={attentionByWorkOrderId.get(wo.id)?.label}
                        >
                          {['register', 'process'].includes(attentionByWorkOrderId.get(wo.id)?.kind || '') ? <CircleAlert className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
                          <span data-wo-attention-label>{attentionByWorkOrderId.get(wo.id)?.label}</span>
                        </button>
                      )}
                    </td>;
                      if (key === 'customer') return <td key={key} className="overflow-hidden px-4 py-3">
                      <WorkOrderCustomerVehicleIdentity
                        className="w-full"
                        customerName={customerIdentityForWO(wo).title}
                        phone={`${customerIdentityForWO(wo).showPic ? `PIC: ${customerIdentityForWO(wo).picName} · ` : ''}${customerIdentityForWO(wo).phone}`}
                        plateNumber={wo.plateNumber}
                        vehicleInfo={wo.vehicleInfo}
                        driverName={customerIdentityForWO(wo).driverName}
                        driverPhone={customerIdentityForWO(wo).driverPhone}
                      />
                    </td>;
                      if (key === 'services') return <td key={key} className="overflow-hidden px-4 py-3">
                      <span className="block w-full truncate text-sm text-gray-800">
                        {wo.services.map(service => service.name).join(', ') || 'Belum ada layanan'}
                      </span>
                      <span className="block text-xs text-gray-500">{wo.services.length} item layanan</span>
                    </td>;
                      if (key === 'total') return <td key={key} className="overflow-hidden whitespace-nowrap px-4 py-3 text-right text-sm">
                      <WorkOrderEstimateAmount amount={wo.total} isLostSales={isLostSalesStatus(wo.status)} />
                    </td>;
                      if (key === 'createdBy') return <td key={key} className="overflow-hidden px-4 py-3">
                      <span className="block w-full truncate text-sm font-semibold text-gray-800" title={wo.createdByName || 'Data lama belum memiliki pencatat pembuat'}>
                        {wo.createdByName || '—'}
                      </span>
                    </td>;
                      if (key === 'actions') return <td key={key} className="sticky right-0 overflow-hidden bg-inherit px-4 py-3 shadow-[-4px_0_10px_rgba(0,0,0,0.05)]">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => shareWorkOrderToWhatsApp(wo)}
                          className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700"
                          title="Bagikan WO ke WhatsApp"
                          aria-label={`Bagikan ${wo.woNumber} ke WhatsApp`}
                        >
                          <MessageCircle className="h-4 w-4" />
                        </button>
                        <button onClick={() => openWorkOrderStandard(wo)} className="rounded-lg p-2 text-gray-600 hover:bg-gray-100 hover:text-blue-700" title="Buka WO">
                          <Eye className="h-4 w-4" />
                        </button>
                        {canShowAdminRowActions && canEditWorkOrderInActiveBranch(wo) && !wo.invoiceId && (
                          <button onClick={() => handleOpenModal(wo)} className="rounded-lg p-2 text-blue-600 hover:bg-blue-100" title="Edit">
                            <Edit className="h-4 w-4" />
                          </button>
                        )}
                        {canShowAdminRowActions && hasPermission('wo:delete') && isDeletableWorkOrderStatus(wo.status) && !wo.invoiceId && (
                          <button onClick={() => void handleDelete(wo)} className="rounded-lg p-2 text-red-600 hover:bg-red-100" title="Hapus">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>;
                      return null;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-gray-200 bg-gray-50 px-4 py-3 text-xs text-gray-600">
            <span>Klik nomor WO atau ikon mata untuk membuka WO pada form standar.</span>
            <span className="font-semibold">{workOrders.length} order kerja</span>
          </div>
        </div>
      )}
      {workOrders.length === 0 && (
        <div className="hidden rounded-xl border border-gray-200 bg-white p-12 text-center shadow-sm lg:block">
          <Wrench className="mx-auto mb-3 h-12 w-12 text-gray-300" />
          <p className="text-lg font-medium text-gray-900">Tidak ada order kerja</p>
          <p className="text-sm text-gray-500">Ubah filter atau buat Order Kerja baru.</p>
        </div>
      )}
    </>
  );
}
