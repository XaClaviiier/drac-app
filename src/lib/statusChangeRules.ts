export type LostSalesReasonOption = {
  id: string;
  label: string;
  isActive: boolean;
  requiresNote?: boolean;
};

const MIN_DURATION_MINUTES = 15;
const MAX_DURATION_MINUTES = 24 * 60;

/** Estimasi pekerjaan diketik dalam jam; hasilnya menit bulat 15..1440, atau null bila tidak sah. */
export function parseEstimatedDurationMinutes(hoursInput: string): number | null {
  if (hoursInput.trim() === '') return null;
  const hours = Number(hoursInput);
  if (!Number.isFinite(hours)) return null;
  const minutes = Math.round(hours * 60);
  return minutes >= MIN_DURATION_MINUTES && minutes <= MAX_DURATION_MINUTES ? minutes : null;
}

/** Alasan Lost Sales final yang dikirim ke server, plus apakah sudah boleh dikonfirmasi. */
export function composeLostSalesReason(
  reason: LostSalesReasonOption | undefined,
  notes: string,
): { text: string; valid: boolean } {
  const note = notes.trim();
  const text = reason?.requiresNote
    ? `${reason.label}: ${note}`
    : note ? `${reason?.label} — ${note}` : (reason?.label || '');
  return { text, valid: Boolean(reason && (!reason.requiresNote || note)) };
}
