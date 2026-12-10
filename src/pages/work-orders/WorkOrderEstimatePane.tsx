import type { WorkOrderService } from '../../types';

export interface WorkOrderEstimatePaneProps {
  formData: { services: WorkOrderService[] };
  totalServices: number;
  isPackageMemberService: (service: WorkOrderService) => boolean;
  serviceReceiptName: (service: WorkOrderService) => string;
}

/** Tab Estimasi editor WO: baris induk (tanpa isi paket) dan total estimasi. */
export default function WorkOrderEstimatePane({
  formData, totalServices, isPackageMemberService, serviceReceiptName,
}: WorkOrderEstimatePaneProps) {
  return (
    <div className="p-4">
      <h4 className="mb-3 border-b border-gray-300 pb-2 text-base font-medium text-blue-600">Biaya / Estimasi</h4>
      <div className="overflow-hidden border border-gray-300">
        {formData.services.filter(service => !isPackageMemberService(service)).map(service => (
          <div key={service.id} className="grid grid-cols-[minmax(0,1fr)_80px_150px] border-b border-gray-200 px-3 py-2 text-sm last:border-b-0">
            <span>{serviceReceiptName(service)}</span><span className="text-center">{service.qty}</span><strong className="text-right">Rp {(service.price * service.qty).toLocaleString('id-ID')}</strong>
          </div>
        ))}
        {formData.services.filter(service => !isPackageMemberService(service)).length === 0 && <p className="px-4 py-12 text-center text-sm text-gray-400">Belum ada layanan atau barang.</p>}
      </div>
      <div className="ml-auto mt-3 flex max-w-sm items-center justify-between border border-gray-300 bg-gray-50 px-4 py-3"><span>Total Estimasi</span><strong className="text-lg text-blue-700">Rp {totalServices.toLocaleString('id-ID')}</strong></div>
    </div>
  );
}
