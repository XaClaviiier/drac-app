import type { Customer, WorkOrder } from '../../types';

export interface WorkOrderDiagnosisSummaryProps {
  editingWO: WorkOrder;
  selectedCustomer: Customer | null;
  customerPhoneForWO: (wo: WorkOrder) => string;
}

/** Ringkasan pelanggan, kendaraan, dan keluhan awal yang menggantikan baris identitas saat mode diagnosa. */
export default function WorkOrderDiagnosisSummary({
  editingWO, selectedCustomer, customerPhoneForWO,
}: WorkOrderDiagnosisSummaryProps) {
  return (
    <div className="relative grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm md:grid-cols-2">
      <div><span className="block text-xs font-semibold uppercase text-slate-500">Pelanggan</span><strong>{selectedCustomer?.name || editingWO.customerName}</strong><span className="ml-2 text-slate-500">{customerPhoneForWO(editingWO)}</span></div>
      <div><span className="block text-xs font-semibold uppercase text-slate-500">Tanggal masuk</span><strong>{editingWO.date}</strong></div>
      <div><span className="block text-xs font-semibold uppercase text-slate-500">Kendaraan</span><strong>{editingWO.vehicleInfo}</strong><span className="ml-2 font-mono text-blue-700">{editingWO.plateNumber}</span></div>
      <div className="md:col-span-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2"><span className="block text-xs font-semibold uppercase text-blue-600">Keluhan awal</span><strong className="mt-0.5 block whitespace-pre-wrap text-slate-900">{editingWO.description || '-'}</strong></div>
    </div>
  );
}
