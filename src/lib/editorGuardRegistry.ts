export type EditorLeaveGuard = () => Promise<boolean>;

/** navigate: pindah modul lewat menu/tab; close-tab: tab modul aktif ditutup. */
export type LeaveIntent = 'navigate' | 'close-tab';

export type EditorGuardOptions = {
  /**
   * true untuk editor yang tetap hidup (tersembunyi) saat pindah modul, mis.
   * Faktur di Layout. Drafnya tidak hilang saat navigasi, jadi hanya ditanya
   * ketika tab modulnya ditutup.
   */
  keepsDraftOnNavigate?: boolean;
};

export type EditorGuardRegistry = {
  /** Daftarkan pemeriksa editor aktif; kembalikan fungsi pelepas. */
  register: (guard: EditorLeaveGuard, options?: EditorGuardOptions) => () => void;
  /** true bila boleh meninggalkan halaman (tidak ada editor, atau editor mengizinkan). */
  requestLeave: (intent?: LeaveIntent) => Promise<boolean>;
};

/**
 * Satu editor dokumen aktif dalam satu waktu. Registrasi terbaru menang;
 * pelepasan hanya menghapus guard miliknya sendiri supaya editor yang baru
 * dipasang tidak ikut terhapus oleh pembersihan editor lama.
 */
export function createEditorGuardRegistry(): EditorGuardRegistry {
  let current: { guard: EditorLeaveGuard; options: EditorGuardOptions } | null = null;
  return {
    register(guard, options = {}) {
      const entry = { guard, options };
      current = entry;
      return () => {
        if (current === entry) current = null;
      };
    },
    async requestLeave(intent = 'navigate') {
      if (!current) return true;
      if (intent === 'navigate' && current.options.keepsDraftOnNavigate) return true;
      return current.guard();
    },
  };
}

export type EditorBaseline = { session: number; fingerprint: string };

/**
 * Baseline "isi saat dibuka" untuk mendeteksi perubahan belum disimpan.
 * Hanya diganti bila sesi editor berganti (buka dokumen/data baru). Komponen
 * yang disembunyikan lalu ditampilkan lagi (React Activity) memasang ulang
 * effect-nya; baseline lama harus tetap dipakai agar draf tetap terdeteksi.
 */
export function nextEditorBaseline(
  current: EditorBaseline | null,
  session: number,
  fingerprint: string,
): EditorBaseline {
  return current?.session === session ? current : { session, fingerprint };
}
