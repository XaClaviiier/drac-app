export interface DialogRank {
  id: string;
  zIndex: number;
}

/**
 * Dialog yang paling atas: z-index tertinggi; bila seri, yang paling akhir di DOM.
 * Dipakai supaya Esc hanya menutup dialog teratas, termasuk dialog non-Modal
 * seperti AccurateNotificationDialog.
 */
export const pickTopmostDialog = (dialogs: DialogRank[]): string | null => {
  let top: DialogRank | null = null;
  for (const dialog of dialogs) {
    if (top === null || dialog.zIndex >= top.zIndex) top = dialog;
  }
  return top ? top.id : null;
};

/** Elemen yang bisa menerima fokus kembali setelah dialog ditutup. */
export interface FocusReturnTarget {
  isConnected: boolean;
  focus?: () => void;
}

/**
 * Kembalikan fokus ke elemen pemicu dialog, tetapi hanya bila elemen itu masih
 * ada di halaman (tombol pemicu bisa ikut hilang saat baris tabel dihapus).
 */
export const restoreFocus = (previous: FocusReturnTarget | null | undefined): boolean => {
  if (!previous?.isConnected || typeof previous.focus !== 'function') return false;
  previous.focus();
  return true;
};

/** True bila overlay ini dialog modal teratas di halaman (untuk Esc). */
export const isTopmostDialog = (overlay: HTMLElement | null): boolean => {
  if (!overlay) return false;
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'));
  const top = pickTopmostDialog(dialogs.map((dialog, index) => ({
    id: String(index),
    zIndex: Number.parseInt(getComputedStyle(dialog).zIndex, 10) || 0,
  })));
  return top !== null && dialogs[Number(top)] === overlay;
};
