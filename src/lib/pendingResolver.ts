/**
 * Satu janji yang menunggu jawaban pengguna (dialog konfirmasi atau isian).
 * Permintaan baru menutup permintaan lama dengan `cancelValue`, dan jawaban
 * hanya diteruskan sekali.
 */
export function createPendingResolver<T>(cancelValue: T) {
  let pending: ((value: T) => void) | null = null;
  return {
    begin(resolve: (value: T) => void) {
      const previous = pending;
      pending = resolve;
      previous?.(cancelValue);
    },
    settle(value: T) {
      const resolve = pending;
      pending = null;
      resolve?.(value);
    },
    /** Tutup permintaan yang masih terbuka dengan nilai batal. */
    cancel() {
      const resolve = pending;
      pending = null;
      resolve?.(cancelValue);
    },
    isPending: () => pending !== null,
  };
}

export type PendingResolver<T> = ReturnType<typeof createPendingResolver<T>>;
