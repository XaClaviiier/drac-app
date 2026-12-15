import { Car, Clock3, Edit, FileText, GitBranch, LockKeyhole, Printer, Save, Search, Undo2, User, X } from 'lucide-react';
import type { Permission, WorkOrder, WorkOrderService } from '../../types';
import { ui } from '../../components/ui/interfaceStandards';
import { validBillingTotal } from '../../lib/billingTreatment';
import { formatAuditTime } from '../../lib/format';
import { isTransferredWorkOrder, workOrderDocumentStatus } from '../../lib/workOrderStatus';
import { closeActionMenuAfterChoice, handleActionMenuBlur, handleActionMenuKeyDown, handleActionMenuToggle } from './actionMenu';
import { renderWorkOrderEventTitle, type WorkOrderTimelineEvent } from './workOrderEventTitle';

type WorkOrderAction = (wo: WorkOrder) => unknown;
type WorkOrderPredicate = (wo: WorkOrder) => boolean;
type ServiceLabel = (service: WorkOrderService) => string;

export interface WorkOrderDetailViewProps {
  detailWO: WorkOrder;
  branchName?: string;
  statusColors: Record<string, string>;
  hasPermission: (permission: Permission) => boolean;
  canShowAdminRowActions: boolean;
  financialTimelineLoading: boolean;
  canShowProcessMenu: WorkOrderPredicate;
  canEditWorkOrderInActiveBranch: WorkOrderPredicate;
  canEditWorkResult: WorkOrderPredicate;
  isPackageMemberService: (service: WorkOrderService) => boolean;
  isPackageHeaderService: (service: WorkOrderService) => boolean;
  packageMembersAfterService: (services: WorkOrderService[], index: number) => WorkOrderService[];
  serviceReceiptName: ServiceLabel;
  serviceItemCode: ServiceLabel;
  serviceBarcodeOrCode: ServiceLabel;
  customerPhoneForWO: (wo: WorkOrder) => string | undefined;
  diagnosisMeasurementLabel: (wo: WorkOrder) => string;
  workOrderAuditTimeline: (wo: WorkOrder) => WorkOrderTimelineEvent[];
  printWorkOrder: WorkOrderAction;
  openLinkedInvoice: WorkOrderAction;
  requestStartProcessing: WorkOrderAction;
  requestStatusChange: (wo: WorkOrder, next: 'Closed') => unknown;
  openCompletionModal: WorkOrderAction;
  handleOpenInvoiceModal: WorkOrderAction;
  handleReopenCompletedWorkOrder: WorkOrderAction;
  openCustomerPayments: (invoiceId: string, createPayment: boolean) => unknown;
  setLostSalesFollowUp: WorkOrderAction;
  handleOpenModal: (wo: WorkOrder, servicesOnly?: boolean) => unknown;
  closeDetailTab: (woId: string) => unknown;
  openLinkedItem: (service: WorkOrderService) => unknown;
  openWorkResultEditor: WorkOrderAction;
  handleOpenDiagnosis: WorkOrderAction;
  setDetailWO: (wo: WorkOrder | null) => unknown;
}

/** Detail WO: layar penuh di HP, subtab penuh di desktop. Hanya baca; semua aksi lewat callback halaman. */
export default function WorkOrderDetailView({
  detailWO, branchName, statusColors, hasPermission, canShowAdminRowActions, financialTimelineLoading,
  canShowProcessMenu, canEditWorkOrderInActiveBranch, canEditWorkResult,
  isPackageMemberService, isPackageHeaderService, packageMembersAfterService,
  serviceReceiptName, serviceItemCode, serviceBarcodeOrCode, customerPhoneForWO, diagnosisMeasurementLabel, workOrderAuditTimeline,
  printWorkOrder, openLinkedInvoice, requestStartProcessing, requestStatusChange, openCompletionModal, handleOpenInvoiceModal,
  handleReopenCompletedWorkOrder, openCustomerPayments, setLostSalesFollowUp, handleOpenModal, closeDetailTab, openLinkedItem,
  openWorkResultEditor, handleOpenDiagnosis, setDetailWO,
}: WorkOrderDetailViewProps) {
  return (
    <div className="fixed inset-0 z-50 block lg:static lg:z-auto lg:px-3 lg:pb-3" role="dialog" aria-modal="true">
      <aside className="absolute inset-0 flex w-full flex-col bg-white shadow-2xl lg:static lg:max-h-[calc(100vh-205px)] lg:min-h-[560px] lg:overflow-hidden lg:rounded-md lg:border lg:border-gray-200 lg:shadow-sm">
        <div className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 sm:px-6 lg:px-3 lg:py-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
            <span className="text-xs text-gray-500">Nomor: <strong className="font-mono text-gray-900">{detailWO.woNumber}</strong></span>
            <button type="button" title="Cetak Order Kerja" aria-label="Cetak Order Kerja" onClick={() => printWorkOrder(detailWO)} className="rounded p-3 text-gray-600 hover:bg-blue-50"><Printer className="h-4 w-4" /></button>
            <span className="text-xs text-gray-500">Cabang: <strong className="text-gray-900">{branchName}</strong></span>
            <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${isTransferredWorkOrder(detailWO) ? 'bg-violet-100 text-violet-800' : statusColors[detailWO.status] || 'bg-gray-100 text-gray-700'}`}>{workOrderDocumentStatus(detailWO)}</span>
            {(detailWO.invoiceId || detailWO.invoiceNumber) && hasPermission('invoice:view') && (
              <button type="button" onClick={() => openLinkedInvoice(detailWO)} className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 hover:underline" title="Buka faktur terkait">
                <FileText className="h-3.5 w-3.5" /> Faktur: {detailWO.invoiceNumber || 'Buka Faktur'}
              </button>
            )}
          </div>
          <div className="hidden shrink-0 items-center gap-2 lg:flex">
            {canShowProcessMenu(detailWO) && <details data-wo-action-menu className="group relative" onToggle={handleActionMenuToggle} onBlur={handleActionMenuBlur} onKeyDown={handleActionMenuKeyDown}>
              <summary className={`${ui.documentAction} cursor-pointer list-none`}>Proses <span className="text-xs">⌄</span></summary>
              <div onClick={closeActionMenuAfterChoice} className="absolute right-0 z-50 mt-1 w-64 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-xl">
                {detailWO.status === 'Register' && <><button type="button" disabled={!detailWO.services.length || !validBillingTotal(detailWO.total, detailWO.billingTreatment)} onClick={() => requestStartProcessing(detailWO)} className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-blue-50 disabled:text-gray-300">Mulai Dikerjakan</button><button type="button" onClick={() => requestStatusChange(detailWO, 'Closed')} className="block w-full px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50">Batalkan / Lost Sales</button></>}
                {detailWO.status === 'Proses' && <><button type="button" onClick={() => openCompletionModal(detailWO)} className="block w-full px-3 py-2 text-left text-sm text-emerald-700 hover:bg-emerald-50">Tandai Selesai</button><button type="button" onClick={() => requestStatusChange(detailWO, 'Closed')} className="block w-full px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50">Batalkan Pekerjaan / Lost Sales</button></>}
                {detailWO.status === 'Selesai' && !detailWO.invoiceId && <>{hasPermission('invoice:create') && validBillingTotal(detailWO.total, detailWO.billingTreatment) && <button type="button" onClick={() => handleOpenInvoiceModal(detailWO)} className="block w-full px-3 py-2 text-left text-sm font-medium text-emerald-700 hover:bg-emerald-50">Buat Faktur</button>}<button type="button" onClick={() => void handleReopenCompletedWorkOrder(detailWO)} className="block w-full px-3 py-2 text-left text-sm text-orange-700 hover:bg-orange-50">Kembali ke Dikerjakan</button><button type="button" onClick={() => requestStatusChange(detailWO, 'Closed')} className="block w-full px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50">Batalkan / Lost Sales</button></>}
                {detailWO.invoiceId && <>{hasPermission('invoice:view') && <button type="button" onClick={() => openLinkedInvoice(detailWO)} className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-blue-50">Lihat Faktur</button>}{hasPermission('payment:create') && <button type="button" onClick={() => openCustomerPayments(detailWO.invoiceId || '', true)} className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-blue-50">Proses Pembayaran</button>}</>}
                {detailWO.status === 'Closed' && !detailWO.continuedToWoId && hasPermission('wo:create') && <button type="button" onClick={() => setLostSalesFollowUp(detailWO)} className="block w-full px-3 py-2 text-left text-sm text-blue-700 hover:bg-blue-50">Tindak Lanjut Lost Sales</button>}
              </div>
            </details>}
            <button type="button" disabled={Boolean(detailWO.invoiceId) || !canEditWorkOrderInActiveBranch(detailWO)} onClick={() => handleOpenModal(detailWO, true)} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300"><Save className="h-4 w-4" /> Simpan</button>
            <button onClick={() => closeDetailTab(detailWO.id)} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100" title="Tutup tab WO"><X className="h-5 w-5" /></button>
          </div>
          <button onClick={() => closeDetailTab(detailWO.id)} className="rounded-lg p-3 text-gray-500 hover:bg-gray-100 lg:hidden" title="Tutup tab WO"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-6 lg:p-3">
          <div className="grid grid-cols-1 gap-3 rounded border border-gray-200 p-3 lg:grid-cols-[minmax(210px,1fr)_minmax(210px,1fr)_230px]">
            <div>
              <p className="mb-1 flex items-center gap-2 text-sm font-medium text-gray-700"><User className="h-4 w-4 text-blue-600" /> Data Pelanggan <LockKeyhole className="ml-auto h-3.5 w-3.5 text-gray-400" /></p>
              <div className="flex h-[42px] items-center rounded-lg border border-gray-300 bg-gray-100 px-3 text-sm text-gray-700"><span className="min-w-0 truncate"><strong>{detailWO.customerName}</strong>{customerPhoneForWO(detailWO) && <span className="ml-2 text-xs text-gray-500">{customerPhoneForWO(detailWO)}</span>}</span></div>
            </div>
            <div>
              <p className="mb-1 flex items-center gap-2 text-sm font-medium text-gray-700"><Car className="h-4 w-4 text-orange-600" /> Data Kendaraan <LockKeyhole className="ml-auto h-3.5 w-3.5 text-gray-400" /></p>
              <div className="flex h-[42px] items-center rounded-lg border border-gray-300 bg-gray-100 px-3 text-sm text-gray-700"><span className="min-w-0 truncate"><strong>{detailWO.plateNumber}</strong><span className="ml-2 text-xs text-gray-500">{detailWO.vehicleInfo}</span></span></div>
            </div>
            <div>
              <p className="mb-1 block text-sm font-medium text-gray-700">Tanggal &amp; Waktu</p>
              <div className="grid grid-cols-[minmax(0,1fr)_108px] gap-2"><div className="flex h-[42px] items-center rounded-lg border border-gray-300 bg-gray-50 px-3 text-sm font-medium text-gray-700">{detailWO.date}</div><div className="flex h-[42px] items-center rounded-lg border border-gray-300 bg-gray-50 px-3 text-sm font-medium text-gray-700">{detailWO.transactionTime?.slice(0, 5) || '-'}</div></div>
            </div>
          </div>
          <div className="rounded border border-gray-200 bg-white p-3">
            <div className="mb-2 flex items-center gap-2">
              <button type="button" disabled={!canEditWorkOrderInActiveBranch(detailWO) || detailWO.status === 'Closed' || Boolean(detailWO.invoiceId)} onClick={() => handleOpenModal(detailWO, true)} className="relative max-w-xl flex-1 text-left disabled:cursor-default"><span className="flex h-10 w-full items-center rounded-lg border border-gray-300 bg-white py-2.5 pl-3 pr-10 text-sm text-gray-500">Cari/Pilih Barang dan Jasa</span><Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /></button>
              <strong className="ml-auto shrink-0 text-sm text-gray-700">{detailWO.services.length} Barang/Jasa</strong>
            </div>
            <div className="app-table-scroll overflow-hidden rounded border border-gray-200">
            <div className="divide-y divide-gray-100 sm:hidden">
              {detailWO.services.filter(service => !isPackageMemberService(service)).map(service => (
                <div key={service.id} className="flex items-center justify-between px-4 py-3 text-sm">
                  <button type="button" onClick={() => openLinkedItem(service)} className="min-w-0 py-1 text-left text-blue-700 hover:underline"><strong className="block break-words">{serviceReceiptName(service)}</strong>{serviceItemCode(service) && <span className="block font-mono text-xs text-gray-500">{serviceItemCode(service)}</span>}<span className="block text-xs text-gray-500">{service.qty} × Rp {service.price.toLocaleString('id-ID')}</span></button>
                  <span className="ml-3 shrink-0 font-semibold tabular-nums">Rp {(service.price * service.qty).toLocaleString('id-ID')}</span>
                </div>
              ))}
            </div>
            <table className="hidden w-full min-w-[720px] text-sm sm:table">
              <thead className="bg-slate-600 text-xs uppercase text-white"><tr><th className="w-12 px-3 py-2.5 text-center">No</th><th className="px-3 py-2.5 text-left">Nama Barang/Jasa</th><th className="w-40 px-3 py-2.5 text-left">Barcode / Kode</th><th className="w-24 px-3 py-2.5 text-center">Qty</th><th className="w-40 px-3 py-2.5 text-right">Harga</th><th className="w-40 px-3 py-2.5 text-right">Total Harga</th><th className="w-14 px-3 py-2.5 text-center">Aksi</th></tr></thead>
              <tbody className="divide-y divide-gray-100">
                {detailWO.services.length > 0 ? detailWO.services.map((service, index) => {
                  if (isPackageMemberService(service)) return null;
                  const members = isPackageHeaderService(service) ? packageMembersAfterService(detailWO.services, index) : [];
                  return <tr key={service.id} className={members.length ? 'bg-purple-50' : 'hover:bg-blue-50/40'}><td className="px-3 py-2.5 text-center text-xs text-gray-400">{detailWO.services.slice(0, index).filter(row => !isPackageMemberService(row)).length + 1}</td><td className="px-3 py-2.5"><button type="button" onClick={() => openLinkedItem(service)} className="block max-w-full text-left hover:underline"><strong className="text-blue-700">{serviceReceiptName(service)}</strong><span className="block font-mono text-[10px] text-blue-500">{serviceItemCode(service)}</span></button>{members.length > 0 && <div className="mt-1 space-y-0.5 border-l-2 border-purple-200 pl-2 text-[10px] text-purple-700">{members.map(member => <button type="button" key={member.id} onClick={() => openLinkedItem(member)} className="block max-w-full text-left hover:underline"><span className="font-mono text-purple-500">{serviceItemCode(member)}</span> · {serviceReceiptName(member)} ×{member.qty}</button>)}</div>}</td><td className="px-3 py-2.5 font-mono text-xs text-gray-600"><button type="button" onClick={() => openLinkedItem(service)} className="hover:text-blue-700 hover:underline">{serviceBarcodeOrCode(service)}</button></td><td className="px-3 py-2.5 text-center">{service.qty}</td><td className="px-3 py-2.5 text-right">Rp {service.price.toLocaleString('id-ID')}</td><td className="px-3 py-2.5 text-right font-semibold">Rp {(service.price * service.qty).toLocaleString('id-ID')}</td><td className="px-3 py-2.5 text-center">{canEditWorkOrderInActiveBranch(detailWO) && detailWO.status !== 'Closed' && !detailWO.invoiceId && <button type="button" onClick={() => handleOpenModal(detailWO, true)} className="rounded p-1.5 text-blue-600 hover:bg-blue-50" title="Edit layanan"><Edit className="h-4 w-4" /></button>}</td></tr>;
                }) : <tr><td colSpan={7} className="h-40 text-center text-sm text-gray-400">Belum ada layanan atau barang.</td></tr>}
              </tbody>
            </table></div>
          </div>
          <div className="grid items-stretch gap-3 md:grid-cols-[minmax(0,1fr)_minmax(260px,340px)]">
            <section className="min-h-[104px] rounded border border-gray-300 bg-white px-4 py-3 text-sm text-gray-700">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h4 className="font-semibold text-gray-900">Catatan</h4>
                {canEditWorkResult(detailWO) && (
                  <button type="button" onClick={() => openWorkResultEditor(detailWO)} className="inline-flex items-center gap-1 rounded border border-blue-200 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50">
                    <Edit className="h-3.5 w-3.5" /> Edit
                  </button>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="min-w-0"><span className="block text-xs font-semibold text-gray-500">Keluhan</span><p className="mt-0.5 whitespace-pre-wrap break-words">{detailWO.description?.trim() || '— Belum diisi'}</p></div>
                <div className="min-w-0 border-t border-gray-100 pt-2 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0"><span className="block text-xs font-semibold text-gray-500">Keterangan Servis</span><p className="mt-0.5 whitespace-pre-wrap break-words">{detailWO.findings?.trim() || detailWO.notes?.trim() || '— Belum diisi'}</p>{diagnosisMeasurementLabel(detailWO) && <p className="mt-1 text-xs font-semibold text-cyan-700">{diagnosisMeasurementLabel(detailWO)}</p>}</div>
              </div>
            </section>
            <section className="flex min-h-[104px] flex-col justify-between rounded border border-gray-300 bg-white px-4 py-3 shadow-sm">
              <span className="text-sm font-medium text-gray-600">Total Estimasi ({detailWO.services.filter(service => !isPackageMemberService(service)).length} item)</span>
              <strong className="text-right text-xl font-bold tabular-nums text-blue-700">Rp {detailWO.total.toLocaleString('id-ID')}</strong>
            </section>
          </div>
          <details className="rounded border border-gray-200 bg-white">
            <summary className="flex cursor-pointer list-none items-center gap-2 p-3 font-semibold text-gray-900">
              <Clock3 className="h-5 w-5 text-blue-600" />
              <span>Timeline WO</span>
              {financialTimelineLoading && <span className="ml-auto text-xs text-gray-400">Memuat transaksi…</span>}
            </summary>
            <div className="relative mx-4 mb-4 ml-6 border-l-2 border-gray-200 pl-6">
              {workOrderAuditTimeline(detailWO).map((event, index) => (
                <div key={`${event.at}-${event.title}-${index}`} className="relative pb-5 last:pb-0">
                  <span className={`absolute -left-[31px] top-1 h-3 w-3 rounded-full ring-4 ring-white ${event.tone}`} />
                  <div className="flex items-start gap-2">
                    {event.linkedWoId && <GitBranch className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />}
                    <div><p className="font-semibold text-gray-900">{renderWorkOrderEventTitle(event)}</p><p className="text-sm text-gray-600">{event.description}</p><p className="mt-1 text-xs text-gray-400">{formatAuditTime(event.at)}</p></div>
                  </div>
                </div>
              ))}
            </div>
          </details>
        </div>
        <div className="flex flex-shrink-0 flex-wrap justify-end gap-2 border-t border-gray-200 bg-gray-50 px-4 py-3 sm:px-6 sm:py-4 lg:hidden">
          {canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Register' && !detailWO.continuedToWoId && (
            <>
              <button onClick={() => { handleOpenDiagnosis(detailWO); setDetailWO(null); }} className="rounded-lg bg-blue-600 min-h-11 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">{detailWO.services.length ? 'Edit Layanan' : '+ Tambah Layanan'}</button>
              {detailWO.services.length > 0 && validBillingTotal(detailWO.total, detailWO.billingTreatment) && <button onClick={() => requestStartProcessing(detailWO)} className="rounded-lg bg-indigo-600 min-h-11 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Setuju · Dikerjakan</button>}
            </>
          )}
          {canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Proses' && (
            <>
              <button onClick={() => { handleOpenModal(detailWO, true); setDetailWO(null); }} className="rounded-lg border border-blue-300 bg-white min-h-11 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50">Tambah/Edit Layanan</button>
              <button onClick={() => openCompletionModal(detailWO)} className="rounded-lg bg-green-600 min-h-11 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700">Tandai Selesai</button>
              <button
                onClick={() => { requestStatusChange(detailWO, 'Closed'); setDetailWO(null); }}
                className="rounded-lg border border-red-700 bg-red-600 min-h-11 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-700"
                style={{ backgroundColor: '#dc2626', borderColor: '#b91c1c', color: '#ffffff' }}
              >
                Batalkan Pekerjaan
              </button>
            </>
          )}
          {hasPermission('invoice:create') && canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Selesai' && !detailWO.invoiceId && validBillingTotal(detailWO.total, detailWO.billingTreatment) && (
            <button onClick={() => { handleOpenInvoiceModal(detailWO); setDetailWO(null); }} className="rounded-lg bg-green-600 min-h-11 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700">Buat Faktur</button>
          )}
          {canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Selesai' && !detailWO.invoiceId && (
            <button onClick={() => { requestStatusChange(detailWO, 'Closed'); setDetailWO(null); }} className="rounded-lg bg-rose-600 min-h-11 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700">Batalkan / Lost Sales</button>
          )}
          {canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Closed' && !detailWO.continuedToWoId && hasPermission('wo:create') && (
            <button onClick={() => setLostSalesFollowUp(detailWO)} className="rounded-lg bg-blue-600 min-h-11 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Tindak Lanjut</button>
          )}
          {canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Register' && <button onClick={() => { handleOpenModal(detailWO); setDetailWO(null); }} className="rounded-lg border border-blue-300 bg-white min-h-11 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50">Edit WO</button>}
          {canShowAdminRowActions && canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Closed' && !detailWO.invoiceId && <button onClick={() => { handleOpenModal(detailWO); setDetailWO(null); }} className="rounded-lg border border-blue-300 bg-white min-h-11 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50">Koreksi Customer/Kendaraan</button>}
          <button onClick={() => closeDetailTab(detailWO.id)} className="rounded-lg border border-gray-300 bg-white min-h-11 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100">Tutup</button>
          {canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Selesai' && !detailWO.invoiceId && (
            <button onClick={() => { const selected = detailWO; setDetailWO(null); void handleReopenCompletedWorkOrder(selected); }} className="inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border border-orange-300 bg-white text-orange-700 hover:bg-orange-50" title="Kembali ke Dikerjakan" aria-label={`Kembalikan ${detailWO.woNumber} ke Dikerjakan`}><Undo2 className="h-5 w-5" /></button>
          )}
          {canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Register' && !detailWO.continuedToWoId && (
            <button
              onClick={() => { requestStatusChange(detailWO, 'Closed'); setDetailWO(null); }}
              className="rounded-lg border border-red-700 bg-red-600 min-h-11 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-700"
              style={{ backgroundColor: '#dc2626', borderColor: '#b91c1c', color: '#ffffff' }}
            >
              Lost Sales
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
