import { invoiceStatusLabel } from '../../lib/billingTreatment';
import { formatBusinessDate } from '../../lib/format';
import type { Permission, WorkOrder } from '../../types';
import type { WorkOrderFinancialTimeline } from './workOrderEditorTypes';

export interface WorkOrderPaymentPaneProps {
  editingWO: WorkOrder | null;
  financialTimeline: WorkOrderFinancialTimeline;
  financialTimelineLoading: boolean;
  hasPermission: (permission: Permission) => boolean;
  canEditWorkOrderInActiveBranch: (wo: WorkOrder) => boolean;
  handleOpenInvoiceFromEditor: (wo: WorkOrder) => void;
  openCustomerPayments: (invoiceId: string, createPayment?: boolean) => void;
}

/** Tab Pembayaran editor WO: ringkasan faktur terkait dan riwayat pembayaran (hanya baca). */
export default function WorkOrderPaymentPane({
  editingWO, financialTimeline, financialTimelineLoading, hasPermission, canEditWorkOrderInActiveBranch, handleOpenInvoiceFromEditor, openCustomerPayments,
}: WorkOrderPaymentPaneProps) {
  return (
    <div data-wo-payment-pane className="p-4">
      {financialTimelineLoading ? <div className="border border-gray-300 bg-gray-50 px-4 py-12 text-center text-sm text-gray-500">Memuat faktur dan pembayaran…</div> : (() => {
        const invoice = financialTimeline.woId === editingWO?.id ? financialTimeline.invoice : null;
        if (!invoice) return <div className="border border-dashed border-gray-300 bg-gray-50 px-4 py-10 text-center text-sm text-gray-500"><p>WO ini belum memiliki faktur penjualan.</p>{editingWO?.status === 'Selesai' && hasPermission('invoice:create') && canEditWorkOrderInActiveBranch(editingWO) && <button type="button" onClick={() => handleOpenInvoiceFromEditor(editingWO)} className="mt-3 border border-emerald-700 bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">Buat Faktur</button>}</div>;
        const remaining = Math.max(0, invoice.total - invoice.payment);
        const isPaid = remaining === 0 && invoice.payment > 0;
        const invoiceRows = [
          ['No. Faktur', invoice.invoiceNumber, 'text-blue-700'],
          ['Total', `Rp ${invoice.total.toLocaleString('id-ID')}`, ''],
          ['Uang Muka', 'Rp 0', ''],
          ['Pembayaran', `Rp ${invoice.payment.toLocaleString('id-ID')}`, ''],
          ['Retur', 'Rp 0', ''],
          ['Piutang', `Rp ${remaining.toLocaleString('id-ID')}`, remaining > 0 ? 'text-orange-700' : 'text-emerald-700'],
        ];
        return <div className="grid min-h-[360px] gap-5 border border-gray-300 bg-white p-3 lg:grid-cols-2">
          <section className="min-w-0">
            <h4 className="mb-2 border-b border-gray-300 pb-2 text-lg font-medium text-blue-600">Informasi Faktur</h4>
            <div data-wo-payment-summary className="grid overflow-hidden border border-gray-300 bg-white text-sm">
              {invoiceRows.map(([label, value, color]) => <div key={label} className="flex items-center justify-between gap-4 border-b border-gray-300 px-3 py-2 last:border-b-0"><span>{label}</span><strong className={`text-right ${color}`}>{value}</strong></div>)}
              <div className="flex items-center justify-between gap-4 border-t border-gray-300 px-3 py-2"><span>Status</span><strong className={`border px-3 py-0.5 ${isPaid ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-orange-300 bg-orange-50 text-orange-700'}`}>{invoiceStatusLabel(invoice)}</strong></div>
              <div data-wo-payment-last-row className="flex items-center justify-between gap-4 border-t border-gray-300 px-3 py-2"><span>Tanggal Faktur</span><strong>{formatBusinessDate(invoice.date)}</strong></div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {hasPermission('invoice:view') && <button type="button" onClick={() => window.location.assign(`/invoices?view=${encodeURIComponent(invoice.id)}`)} className="border border-blue-600 px-3 py-1.5 font-medium text-blue-700 hover:bg-blue-50">Lihat Faktur</button>}
              {financialTimeline.canViewPayments && hasPermission('payment:view') && <button type="button" onClick={() => openCustomerPayments(invoice.id)} className="border border-blue-600 px-3 py-1.5 font-medium text-blue-700 hover:bg-blue-50">Buka Daftar Pembayaran</button>}
              {remaining > 0 && hasPermission('payment:create') && <button type="button" onClick={() => openCustomerPayments(invoice.id, true)} className="border border-emerald-700 bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700">+ Pembayaran</button>}
            </div>
          </section>
          <section className="relative min-w-0 overflow-hidden">
            <h4 className="mb-2 border-b border-gray-300 pb-2 text-lg font-medium text-blue-600">Riwayat Pembayaran</h4>
            {financialTimeline.canViewPayments ? <div data-wo-payment-history className="relative z-10 max-h-64 space-y-2 overflow-y-auto overscroll-contain pr-1">{financialTimeline.payments.map(payment => <div key={payment.id} className="border border-gray-300 bg-white px-3 py-2 text-sm"><div className="flex items-start justify-between gap-4"><strong className="text-blue-700">{payment.paymentNumber}</strong><strong>Rp {payment.amount.toLocaleString('id-ID')}</strong></div><div className="mt-1 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-gray-500"><span>{formatBusinessDate(payment.date)} · {payment.paymentMethod}{payment.accountName ? ` · ${payment.accountName}` : ''}</span><span>{payment.createdByName || '-'}</span></div></div>)}{financialTimeline.payments.length === 0 && <div className="border border-dashed border-gray-300 px-4 py-8 text-center text-sm text-gray-400">Belum ada pembayaran untuk faktur ini.</div>}</div> : <div className="border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">Anda tidak memiliki hak akses untuk melihat rincian pembayaran.</div>}
            {isPaid && <div aria-label="Faktur lunas" className="pointer-events-none absolute left-1/2 top-[58%] z-0 -translate-x-1/2 -translate-y-1/2 -rotate-12 rounded-full border-[6px] border-emerald-300/50 px-7 py-5 text-4xl font-black tracking-wider text-emerald-400/50">LUNAS</div>}
          </section>
        </div>;
      })()}
    </div>
  );
}
