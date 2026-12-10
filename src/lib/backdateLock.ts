export type BackdateValues = { date: string; time: string };

export type BackdateLockAction = 'deny' | 'lock' | 'unlock';

/** Apa yang terjadi saat tombol kunci tanggal mundur ditekan. */
export function backdateLockAction({ unlocked, canBackdate }: { unlocked: boolean; canBackdate: boolean }): BackdateLockAction {
  if (!canBackdate) return 'deny';
  return unlocked ? 'lock' : 'unlock';
}

/**
 * Nilai tanggal/waktu setelah dikunci lagi. Dokumen tersimpan kembali ke tanggal
 * awalnya supaya tanggal lama tidak tergeser tanpa sengaja; dokumen baru kembali ke sekarang.
 */
export function lockedBackdateValues(baseline: BackdateValues | null, now: BackdateValues): BackdateValues {
  return baseline ? { ...baseline } : { ...now };
}
