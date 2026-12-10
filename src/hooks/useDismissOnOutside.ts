import { useEffect, useRef, type RefObject } from 'react';

/**
 * Tutup panel saat pointer atau fokus berpindah ke luar `containerRef`, atau saat Escape ditekan.
 * Listener hanya terpasang selama `open` bernilai true.
 *
 * Beda dengan `useOutsideDismiss`: berbasis ref (bukan selector) dan ikut menutup saat fokus
 * keyboard keluar (`focusin`), bukan hanya saat pointer ditekan di luar.
 */
export function useDismissOnOutside(open: boolean, containerRef: RefObject<HTMLElement | null>, onDismiss: () => void) {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!open) return;
    const closeWhenFocusLeaves = (event: PointerEvent | FocusEvent) => {
      const target = event.target;
      if (target instanceof Node && !containerRef.current?.contains(target)) {
        onDismissRef.current();
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismissRef.current();
    };
    document.addEventListener('pointerdown', closeWhenFocusLeaves);
    document.addEventListener('focusin', closeWhenFocusLeaves);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeWhenFocusLeaves);
      document.removeEventListener('focusin', closeWhenFocusLeaves);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open, containerRef]);
}
