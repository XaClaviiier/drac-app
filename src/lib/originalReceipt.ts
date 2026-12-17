/** Nomor nota fisik (nota asli) wajib dilengkapi untuk faktur yang dibuat mulai tanggal ini. */
export const ORIGINAL_RECEIPT_REQUIRED_FROM = '2026-12-16';

export const ORIGINAL_RECEIPT_MISSING_LABEL = 'Nota asli belum diisi';

interface ReceiptSubject {
  manualReceiptNumber?: string | null;
  billingTreatment?: 'normal' | 'goodwill';
  createdAt?: string | null;
}

/**
 * Faktur normal baru tanpa nomor nota asli. Faktur lama dan faktur goodwill tidak ditandai.
 * Faktur yang baru dibuat di sesi ini belum punya createdAt, jadi dianggap baru.
 */
export function originalReceiptMissing(invoice?: ReceiptSubject | null): boolean {
  if (!invoice || invoice.billingTreatment === 'goodwill') return false;
  if (invoice.manualReceiptNumber?.trim()) return false;
  const createdDay = invoice.createdAt?.slice(0, 10);
  return !createdDay || createdDay >= ORIGINAL_RECEIPT_REQUIRED_FROM;
}
