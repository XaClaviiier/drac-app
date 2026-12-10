import { CheckCircle2 } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import type { WorkOrder } from '../../types';

type WorkResultEditorDialogProps = {
  wo: Pick<WorkOrder, 'woNumber' | 'plateNumber'>;
  complaint: string;
  result: string;
  busy: boolean;
  onComplaintChange: (value: string) => void;
  onResultChange: (value: string) => void;
  onClose: () => void;
  onSave: () => void;
};

/** Ubah keluhan pelanggan dan keterangan servis WO. Sheet layar penuh di HP. */
export default function WorkResultEditorDialog({ wo, complaint, result, busy, onComplaintChange, onResultChange, onClose, onSave }: WorkResultEditorDialogProps) {
  return (
    <Modal
      title="Edit Catatan"
      subtitle={`${wo.woNumber} · ${wo.plateNumber}`}
      onClose={onClose}
      size="md"
      layer="nested"
      busy={busy}
      fullScreenOnMobile
      footer={(
        <div className="flex gap-3 sm:justify-end">
          <button type="button" disabled={busy} onClick={onClose} className="flex-1 rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 sm:flex-none">Batal</button>
          <button type="button" disabled={busy} onClick={onSave} className="inline-flex flex-[1.5] items-center justify-center gap-2 rounded-lg bg-cyan-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-cyan-700 disabled:cursor-wait disabled:opacity-60 sm:flex-none">
            <CheckCircle2 className="h-4 w-4" />
            {busy ? 'Menyimpan...' : 'Simpan Catatan'}
          </button>
        </div>
      )}
    >
      <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
        <label className="block text-sm font-semibold text-gray-900">
          Keluhan Pelanggan <span className="text-red-500">*</span>
          <textarea rows={7} value={complaint} onChange={event => onComplaintChange(event.target.value)} placeholder="Tuliskan keluhan pelanggan..." className="mt-2 w-full resize-y rounded-xl border border-gray-300 px-3 py-3 text-sm font-normal outline-none focus:border-cyan-500" autoFocus />
        </label>
        <label className="block text-sm font-semibold text-gray-900">
          Keterangan Servis
          <textarea rows={7} value={result} onChange={event => onResultChange(event.target.value)} placeholder="Tuliskan pekerjaan atau hasil servis..." className="mt-2 w-full resize-y rounded-xl border border-gray-300 px-3 py-3 text-sm font-normal outline-none focus:border-cyan-500" />
        </label>
      </div>
    </Modal>
  );
}
