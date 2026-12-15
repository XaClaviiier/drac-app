// Potongan tampilan daftar WO yang dipakai tabel desktop, ringkasan HP, dan editor.
// formatPlateNumber sengaja belum disatukan dengan salinan di modul lain (menunggu keputusan produk).
import OriginalReceiptFill from '../../components/OriginalReceiptFill';
import { originalReceiptMissing } from '../../lib/originalReceipt';
import type { SalesInvoice, WorkOrder } from '../../types';

const DELETABLE_WORK_ORDER_STATUSES = ['Register', 'Selesai', 'Closed'] as const;
export const isDeletableWorkOrderStatus = (status: string) => (DELETABLE_WORK_ORDER_STATUSES as readonly string[]).includes(status);
export const formatPlateNumber = (value?: string) => {
  const normalized = String(value || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (!normalized) return '-';
  const match = normalized.match(/^([A-Z]{1,2})(\d{1,4})([A-Z]{0,3})$/);
  if (!match) return String(value || '').trim().toUpperCase();
  return [match[1], match[2], match[3]].filter(Boolean).join(' ');
};

/** Nomor nota asli dari faktur WO, atau peringatan bila faktur baru belum mengisinya. Tanpa faktur yang terlihat, tidak menampilkan apa pun. */
export const WorkOrderOriginalReceipt = ({ wo, invoices, className = '', onSaveReceipt }: { wo: WorkOrder; invoices: SalesInvoice[]; className?: string; onSaveReceipt?: (invoiceId: string, manualReceiptNumber: string) => Promise<void> }) => {
  if (!wo.invoiceId) return null;
  const invoice = invoices.find(candidate => candidate.id === wo.invoiceId && candidate.branchId === wo.branchId);
  const receipt = invoice?.manualReceiptNumber?.trim();
  if (receipt) return <span className={`block text-[10px] font-semibold text-gray-600 ${className}`} title="No. Nota Asli">Nota {receipt}</span>;
  if (invoice && originalReceiptMissing(invoice)) return <OriginalReceiptFill className={`text-[10px] ${className}`} onSave={onSaveReceipt ? number => onSaveReceipt(invoice.id, number) : undefined} />;
  return null;
};

export const WorkOrderEstimateAmount = ({ amount, isLostSales }: { amount: number; isLostSales: boolean }) => (
  <span className="inline-flex flex-col items-end leading-tight">
    <span className={`font-bold ${isLostSales ? 'text-gray-400 line-through decoration-gray-400 decoration-1' : 'text-gray-900'}`}>
      Rp {amount.toLocaleString('id-ID')}
    </span>
    {isLostSales && <span className="mt-0.5 text-[9px] font-medium uppercase tracking-wide text-gray-400">Estimasi Lost Sales</span>}
  </span>
);

export const WorkOrderCustomerVehicleIdentity = ({
  customerName,
  phone,
  plateNumber,
  vehicleInfo,
  driverName,
  driverPhone,
  className = '',
}: {
  customerName: string;
  phone: string;
  plateNumber: string;
  vehicleInfo: string;
  driverName?: string;
  driverPhone?: string;
  className?: string;
}) => (
  <span className={`block min-w-0 ${className}`}>
    <span className="flex min-w-0 items-baseline gap-1.5 text-sm font-bold text-gray-900">
      <span className="truncate">{customerName}</span><span aria-hidden="true" className="text-gray-400">—</span><span className="flex-shrink-0 font-mono">{formatPlateNumber(plateNumber)}</span>
    </span>
    <span className="mt-0.5 flex min-w-0 items-baseline gap-1.5 text-xs text-gray-600">
      <span className="truncate">{phone || '-'}</span><span aria-hidden="true" className="text-gray-300">—</span><span className="truncate text-gray-500">{vehicleInfo.replace(/\s+-\s+/g, ' · ')}</span>
    </span>
    {driverName && <span className="mt-0.5 block truncate text-xs font-medium text-amber-700">Dibawa oleh: {driverName}{driverPhone ? ` · ${driverPhone}` : ''}</span>}
  </span>
);
