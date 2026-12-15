import { useState, type ReactNode } from 'react';
import Modal from '../../components/ui/Modal';
import type { WorkOrder } from '../../types';
import {
  composeLostSalesReason,
  parseEstimatedDurationMinutes,
  type LostSalesReasonOption,
} from '../../lib/statusChangeRules';

const DURATION_PRESETS_HOURS = [0.5, 1, 1.5, 2, 3, 4];

type StatusChangeDialogProps = {
  wo: WorkOrder;
  next: WorkOrder['status'];
  lostSalesReasons: LostSalesReasonOption[];
  currentStatusBadge: ReactNode;
  nextStatusBadge: ReactNode;
  estimatedDurationInput: string;
  onEstimatedDurationChange: (value: string) => void;
  isChangingStatus: boolean;
  onClose: () => void;
  onConfirm: (reason?: string) => void;
};

/**
 * Konfirmasi ubah status WO. Pembatalan (Closed/Lost Sales) memakai dua langkah
 * dan menyimpan pilihan alasannya sendiri; dialog dipasang ulang tiap dibuka,
 * jadi langkah dan alasan selalu mulai dari awal.
 */
export default function StatusChangeDialog({
  wo,
  next,
  lostSalesReasons,
  currentStatusBadge,
  nextStatusBadge,
  estimatedDurationInput,
  onEstimatedDurationChange,
  isChangingStatus,
  onClose,
  onConfirm,
}: StatusChangeDialogProps) {
  const [cancelStep, setCancelStep] = useState<1 | 2>(1);
  const [reasonChoice, setReasonChoice] = useState('');
  const [reasonNotes, setReasonNotes] = useState('');

  const needsReason = next === 'Closed';
  const selectedReason = lostSalesReasons.find(reason => reason.id === reasonChoice);
  const finalReason = composeLostSalesReason(selectedReason, reasonNotes);
  const durationValid = next !== 'Proses' || parseEstimatedDurationMinutes(estimatedDurationInput) !== null;

  const secondaryButton = 'min-h-11 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50';
  const primaryButton = 'min-h-11 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-gray-300';

  const footer = (
    <div className="flex justify-end gap-2">
      {needsReason && cancelStep === 2
        ? <button type="button" onClick={() => setCancelStep(1)} className={secondaryButton}>Kembali</button>
        : <button type="button" onClick={onClose} className={secondaryButton}>{needsReason ? 'Tidak' : 'Batal'}</button>}
      {needsReason
        ? cancelStep === 1
          ? <button type="button" onClick={() => setCancelStep(2)} className={`${primaryButton} bg-rose-600 hover:bg-rose-700`}>Ya, Lanjutkan</button>
          : <button type="button" onClick={() => onConfirm(finalReason.text)} disabled={!finalReason.valid || isChangingStatus} className={`${primaryButton} bg-red-700 hover:bg-red-800`}>{isChangingStatus ? 'Memproses...' : 'Batalkan & Jadikan Lost Sales'}</button>
        : <button type="button" onClick={() => onConfirm()} disabled={isChangingStatus || !durationValid} className={`${primaryButton} bg-blue-600 hover:bg-blue-700`}>{isChangingStatus ? 'Memproses...' : 'Ya, Ubah Status'}</button>}
    </div>
  );

  return (
    <Modal
      title={needsReason ? 'Batalkan Pekerjaan' : 'Ubah status WO'}
      subtitle={needsReason ? `Konfirmasi ${cancelStep} dari 2` : undefined}
      onClose={onClose}
      layer="dialog"
      size="sm"
      footer={footer}
    >
      <div className="space-y-4 p-6 text-sm">
        <p className="text-gray-700">
          Ubah status <strong className="font-mono">{wo.woNumber}</strong> dari {currentStatusBadge}
          {' → '}
          {nextStatusBadge}?
        </p>
        <div className="space-y-0.5 rounded-lg bg-gray-50 p-3 text-xs text-gray-600">
          <p>Pelanggan: <strong>{wo.customerName}</strong> ({wo.plateNumber})</p>
          <p>Layanan: {wo.services.length} item</p>
          <p>Total: Rp {wo.total.toLocaleString('id-ID')}</p>
        </div>
        {next === 'Proses' && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">Estimasi Pekerjaan <span className="text-red-500">*</span></label>
            <div className="flex items-center gap-2">
              <input type="number" min={0.25} max={24} step={0.25} value={estimatedDurationInput} onChange={event => onEstimatedDurationChange(event.target.value)} className="h-11 min-w-0 flex-1 rounded-lg border border-gray-300 px-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
              <span className="text-xs text-gray-500">Jam</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {DURATION_PRESETS_HOURS.map(hours => (
                <button key={hours} type="button" onClick={() => onEstimatedDurationChange(String(hours))} className={`min-h-10 rounded-full border px-3 py-1 text-xs font-semibold ${estimatedDurationInput === String(hours) ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>{hours.toLocaleString('id-ID')} jam</button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-gray-500">Target selesai dihitung server saat pekerjaan mulai. Jika terlewati, tabel WO menampilkan Dikerjakan Terlambat.</p>
          </div>
        )}
        {needsReason && cancelStep === 1 && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-800">
            <strong>Apakah betul pekerjaan ini mau dibatalkan?</strong>
            <p className="mt-1 text-xs">WO akan menjadi Lost Sales. Data layanan tetap tersimpan dan pembatalan tercatat pada timeline.</p>
          </div>
        )}
        {needsReason && cancelStep === 2 && (
          <>
            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-700">Alasan Lost Sales <span className="text-red-500">*</span></label>
              <select value={reasonChoice} onChange={event => setReasonChoice(event.target.value)} className="w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-rose-500">
                <option value="">Pilih alasan pembatalan</option>
                {lostSalesReasons.map(reason => <option key={reason.id} value={reason.id}>{reason.label}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-700">Catatan {selectedReason?.requiresNote ? <span className="text-red-500">*</span> : '(opsional)'}</label>
              <textarea value={reasonNotes} onChange={event => setReasonNotes(event.target.value)} rows={2} placeholder="Tambahkan rincian alasan" className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-rose-500" />
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
