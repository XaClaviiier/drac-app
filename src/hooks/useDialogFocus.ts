import { useEffect, type RefObject } from 'react';
import { restoreFocus } from '../lib/dialogStack';

/**
 * Selama dialog terbuka: pindahkan fokus ke panel bila belum ada di dalamnya
 * (autoFocus milik isi dialog tetap didahulukan), lalu kembalikan fokus ke
 * elemen pemicu saat dialog ditutup.
 */
export function useDialogFocus(open: boolean, panelRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) panel.focus();
    return () => { restoreFocus(previous); };
  }, [open, panelRef]);
}
