// Potongan tampilan daftar WO yang dipakai tabel desktop, ringkasan HP, dan editor.
// formatPlateNumber sengaja belum disatukan dengan salinan di modul lain (menunggu keputusan produk).
const DELETABLE_WORK_ORDER_STATUSES = ['Register', 'Selesai', 'Closed'] as const;
export const isDeletableWorkOrderStatus = (status: string) => (DELETABLE_WORK_ORDER_STATUSES as readonly string[]).includes(status);
export const formatPlateNumber = (value?: string) => {
  const normalized = String(value || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (!normalized) return '-';
  const match = normalized.match(/^([A-Z]{1,2})(\d{1,4})([A-Z]{0,3})$/);
  if (!match) return String(value || '').trim().toUpperCase();
  return [match[1], match[2], match[3]].filter(Boolean).join(' ');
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
