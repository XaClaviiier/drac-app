import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import BillingTreatmentSelect from '../../components/BillingTreatmentSelect';
import type { BillingTreatment, WorkOrder } from '../../types';

export type CompletionForm = { temperature: string; lp: string; hp: string; note: string };

const COMPLETION_NOTE_TEMPLATES = [
  'Pekerjaan selesai, AC kembali dingin dan berfungsi normal.',
  'Pekerjaan selesai dan sudah diuji bersama pelanggan.',
  'Pekerjaan selesai, pelanggan menyetujui hasil pengerjaan.',
];

const MEASUREMENTS: Array<{ key: 'temperature' | 'lp' | 'hp'; label: string; placeholder: string }> = [
  { key: 'temperature', label: 'Suhu (°C)', placeholder: '8' },
  { key: 'lp', label: 'LP (psi)', placeholder: '35' },
  { key: 'hp', label: 'HP (psi)', placeholder: '180' },
];

type CompletionDialogProps = {
  wo: WorkOrder;
  form: CompletionForm;
  error: string;
  busy: boolean;
  onBillingTreatmentChange: (billingTreatment: BillingTreatment) => void;
  /** Ubah sebagian isian; halaman sekaligus menghapus pesan galat. */
  onFormChange: (patch: Partial<CompletionForm>) => void;
  onClose: () => void;
  onSubmit: () => void;
};

/** Form penyelesaian pekerjaan: pengukuran akhir dan catatan hasil. Sheet layar penuh di HP. */
export default function CompletionDialog({ wo, form, error, busy, onBillingTreatmentChange, onFormChange, onClose, onSubmit }: CompletionDialogProps) {
  const hasDiagnosisMeasurement = wo.diagnosisTemperature !== undefined || wo.diagnosisLp !== undefined || wo.diagnosisHp !== undefined;
  return (
    <Modal
      title="Penyelesaian Pekerjaan"
      subtitle={`${wo.woNumber} · ${wo.plateNumber}`}
      onClose={onClose}
      size="lg"
      layer="nested"
      busy={busy}
      fullScreenOnMobile
      footer={(
        <div className="flex gap-3 sm:justify-end">
          <button type="button" disabled={busy} onClick={onClose} className="flex-1 rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 sm:flex-none">Batal</button>
          <button type="button" disabled={busy} onClick={onSubmit} className="inline-flex flex-[1.5] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60 sm:flex-none">
            <CheckCircle2 className="h-4 w-4" />{busy ? 'Menyimpan...' : 'Simpan & Selesaikan'}
          </button>
        </div>
      )}
    >
      <div className="space-y-5 p-5 sm:p-6">
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm">
          <div className="flex justify-between gap-4"><span className="text-gray-500">Pelanggan</span><strong className="text-right text-gray-900">{wo.customerName}</strong></div>
          <div className="mt-1 flex justify-between gap-4"><span className="text-gray-500">Kendaraan</span><strong className="text-right text-gray-900">{wo.vehicleInfo}</strong></div>
          <div className="mt-1 flex justify-between gap-4"><span className="text-gray-500">Total pekerjaan</span><strong className="text-blue-700">Rp {wo.total.toLocaleString('id-ID')}</strong></div>
        </div>

        <BillingTreatmentSelect id="completion-billing-treatment" onlyWhenGoodwill value={wo.billingTreatment} disabled={busy} onChange={onBillingTreatmentChange} />
        {hasDiagnosisMeasurement && (
          <div className="rounded-xl border border-cyan-200 bg-cyan-50 p-3 text-sm text-cyan-900">
            <p className="font-semibold">Pengukuran saat diagnosa</p>
            <p className="mt-1">Suhu: {wo.diagnosisTemperature ?? '-'}°C · LP: {wo.diagnosisLp ?? '-'} psi · HP: {wo.diagnosisHp ?? '-'} psi</p>
          </div>
        )}

        <div>
          <div className="mb-2">
            <h4 className="font-semibold text-gray-900">Pengukuran akhir</h4>
            <p className="text-xs text-gray-500">Opsional, tetapi jika diisi ketiganya harus lengkap.</p>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {MEASUREMENTS.map(field => (
              <label key={field.key} className="text-xs font-semibold text-gray-700">{field.label}
                <input inputMode="decimal" value={form[field.key]} onChange={event => onFormChange({ [field.key]: event.target.value })} placeholder={field.placeholder} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-right text-base font-semibold outline-none focus:border-emerald-500" />
              </label>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="completion-note" className="mb-1 block text-sm font-semibold text-gray-800">Catatan hasil pekerjaan</label>
          <p className="mb-2 text-xs text-gray-500">Wajib bila pengukuran akhir tidak diisi lengkap.</p>
          <div className="mb-2 flex flex-wrap gap-2">
            {COMPLETION_NOTE_TEMPLATES.map(template => (
              <button key={template} type="button" onClick={() => onFormChange({ note: template })} className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-left text-xs font-medium text-emerald-800 hover:bg-emerald-100">
                {template.replace(/\.$/, '')}
              </button>
            ))}
          </div>
          <textarea id="completion-note" rows={4} value={form.note} onChange={event => onFormChange({ note: event.target.value })} placeholder="Tuliskan hasil akhir, pengujian, atau keterangan pekerjaan..." className="w-full resize-y rounded-xl border border-gray-300 px-3 py-3 text-sm outline-none focus:border-emerald-500" />
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </Modal>
  );
}
