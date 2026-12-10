import type { BillingTreatment, WorkOrder } from '../types';
import { validBillingTotal } from './billingTreatment';

/** Isian dialog Penyelesaian WO. Angka disimpan sebagai teks agar koma desimal tetap bisa diketik. */
export type CompletionForm = { temperature: string; lp: string; hp: string; note: string };

export const EMPTY_COMPLETION_FORM: CompletionForm = { temperature: '', lp: '', hp: '', note: '' };

export type CompletionMeasurements = [temperature: number, lp: number, hp: number];

export type CompletionValidation =
  | { ok: false; error: string }
  | { ok: true; measurements: CompletionMeasurements | null };

const measurementText = (value: number | null | undefined) => (value === undefined || value === null ? '' : String(value));

export const completionFormFromWorkOrder = (wo: WorkOrder): CompletionForm => ({
  temperature: measurementText(wo.finalTemperature),
  lp: measurementText(wo.finalLp),
  hp: measurementText(wo.finalHp),
  note: wo.findings?.trim() || '',
});

/**
 * Syarat menandai WO Selesai: rincian dan total tagihan sah, lalu pengukuran akhir
 * lengkap (Suhu, LP, HP) atau catatan hasil kerja. `measurements` bernilai null bila
 * pengukuran tidak diisi sama sekali.
 */
export const validateCompletion = (wo: WorkOrder, form: CompletionForm): CompletionValidation => {
  if (!wo.services.length || !validBillingTotal(wo.total, wo.billingTreatment)) {
    return { ok: false, error: 'Isi rincian pekerjaan. Untuk total Rp0, pilih Gratis / Goodwill.' };
  }
  const values = [form.temperature, form.lp, form.hp];
  const filled = values.filter(value => value.trim() !== '').length;
  if (filled > 0 && filled < 3) {
    return { ok: false, error: 'Jika mengisi hasil pengukuran, Suhu, LP, dan HP harus diisi lengkap.' };
  }
  if (filled === 0 && !form.note.trim()) {
    return { ok: false, error: 'Isi Suhu, LP, dan HP secara lengkap atau tuliskan catatan hasil pekerjaan.' };
  }
  if (filled === 0) return { ok: true, measurements: null };
  const parsed = values.map(value => Number(value.replace(',', '.')));
  if (parsed.some(value => !Number.isFinite(value))) {
    return { ok: false, error: 'Nilai Suhu, LP, atau HP tidak valid. Gunakan angka, misalnya 8 atau 35.5.' };
  }
  return { ok: true, measurements: parsed as CompletionMeasurements };
};

/** WO berstatus Selesai beserta log status. Tanpa pengukuran, nilai akhir lama dipertahankan. */
export const buildCompletedWorkOrder = (
  wo: WorkOrder,
  form: CompletionForm,
  measurements: CompletionMeasurements | null,
  user: { id?: string; name?: string } | null | undefined,
  now: string,
): WorkOrder => ({
  ...wo,
  status: 'Selesai',
  finalTemperature: measurements ? measurements[0] : wo.finalTemperature,
  finalLp: measurements ? measurements[1] : wo.finalLp,
  finalHp: measurements ? measurements[2] : wo.finalHp,
  findings: form.note.trim() || wo.findings,
  statusLog: [
    ...(wo.statusLog || []),
    {
      from: wo.status,
      to: 'Selesai',
      at: now,
      byUserId: user?.id || '-',
      byUserName: user?.name || 'System',
      reason: 'Pekerjaan selesai dan hasil akhir dicatat.',
    },
  ],
});

/** Gratis / Goodwill menolkan harga dan total; perlakuan lain membiarkan rincian apa adanya. */
export const applyCompletionBillingTreatment = (wo: WorkOrder, billingTreatment: BillingTreatment): WorkOrder => ({
  ...wo,
  billingTreatment,
  services: billingTreatment === 'goodwill' ? wo.services.map(service => ({ ...service, price: 0 })) : wo.services,
  total: billingTreatment === 'goodwill' ? 0 : wo.total,
});
