import { ArrowLeftRight, Building2 } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import type { WorkOrder } from '../../types';

type ContinueWorkOrderDialogProps = {
  wo: WorkOrder;
  sourceBranchName?: string;
  targetBranchName?: string;
  onClose: () => void;
  onSubmit: () => void;
};

/** Konfirmasi membuat WO lanjutan di cabang aktif dari hasil pengecekan cabang lain. */
export default function ContinueWorkOrderDialog({
  wo,
  sourceBranchName,
  targetBranchName,
  onClose,
  onSubmit,
}: ContinueWorkOrderDialogProps) {
  return (
    <Modal
      title="Lanjutkan Pengerjaan"
      subtitle={`Dari ${wo.woNumber}`}
      onClose={onClose}
      size="md"
      footer={(
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-5 py-2.5 font-medium text-gray-700 hover:bg-gray-50">Batal</button>
          <button type="button" onClick={onSubmit} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-2.5 font-semibold text-white hover:bg-blue-700">
            <ArrowLeftRight className="h-4 w-4" /> Buat WO Lanjutan
          </button>
        </div>
      )}
    >
      <div className="space-y-4 p-6">
        <div className="rounded-lg bg-gray-50 p-3 text-sm">
          <div className="flex justify-between py-0.5"><span className="text-gray-500">Pelanggan</span><span className="font-medium">{wo.customerName}</span></div>
          <div className="flex justify-between py-0.5"><span className="text-gray-500">Kendaraan</span><span className="font-medium">{wo.plateNumber}</span></div>
          <div className="flex justify-between py-0.5"><span className="text-gray-500">Estimasi</span><span className="font-medium">Rp {wo.total.toLocaleString('id-ID')}</span></div>
          <div className="mt-2 flex items-center justify-between border-t border-gray-200 pt-2">
            <span className="text-gray-500">Dicek di</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">
              <Building2 className="h-3 w-3" />
              {sourceBranchName}
            </span>
          </div>
          <div className="flex items-center justify-between py-1">
            <span className="text-gray-500">Dikerjakan di</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-cyan-100 px-2 py-0.5 text-xs font-semibold text-cyan-700">
              <Building2 className="h-3 w-3" />
              {targetBranchName}
            </span>
          </div>
        </div>

        {wo.description && (
          <div className="rounded-lg border border-blue-100 bg-blue-50 p-3">
            <p className="text-xs font-semibold text-blue-800">Keluhan Pelanggan</p>
            <p className="mt-0.5 text-sm text-blue-900">{wo.description}</p>
          </div>
        )}

        {wo.services.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium text-gray-700">Rekomendasi dari pengecekan ({wo.services.length} item)</p>
            <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-gray-200 p-2">
              {wo.services.map(service => (
                <div key={service.id} className="flex justify-between text-xs">
                  <span className="text-gray-700">{service.name} ×{service.qty}</span>
                  <span className="font-medium text-gray-900">Rp {(service.price * service.qty).toLocaleString('id-ID')}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-3 text-xs text-cyan-800">
          <p className="mb-1 font-semibold">Yang akan terjadi:</p>
          <ul className="list-inside list-disc space-y-0.5 text-cyan-700">
            <li>WO baru dibuat di <strong>{targetBranchName}</strong> dengan status <strong>Proses</strong></li>
            <li>Data pelanggan, kendaraan, keluhan & rekomendasi <strong>tersalin otomatis</strong></li>
            <li>{wo.woNumber} ditandai <strong>"sudah dilanjutkan"</strong> dan tidak akan ditagih</li>
            <li>Stok & omzet nanti masuk ke cabang ini saat difakturkan</li>
          </ul>
        </div>
      </div>
    </Modal>
  );
}
