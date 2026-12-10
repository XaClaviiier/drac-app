import { useEffect, useRef, type RefObject } from 'react';

type ContainerRef = RefObject<HTMLElement | null>;
type ContainerLike = { contains: (node: Node) => boolean } | null | undefined;

export type DismissOnOutsideOptions = {
  /** Tutup juga saat fokus keyboard keluar (`focusin` di luar container). Bawaan: true. */
  focusOut?: boolean;
  /** Tutup saat Escape ditekan. Bawaan: true. */
  escape?: boolean;
};

/**
 * Pasang listener tutup-di-luar pada `document` dan kembalikan fungsi pelepas.
 * `getContainers` dibaca saat event terjadi, jadi panel portal (mis. daftar
 * dropdown di luar field) cukup ikut didaftarkan sebagai container.
 */
export function attachOutsideDismiss(
  getContainers: () => ContainerLike[],
  onDismiss: () => void,
  { focusOut = true, escape = true }: DismissOnOutsideOptions = {},
) {
  const closeWhenFocusLeaves = (event: PointerEvent | FocusEvent) => {
    const target = event.target;
    if (target instanceof Node && !getContainers().some(container => container?.contains(target))) {
      onDismiss();
    }
  };
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key === 'Escape') onDismiss();
  };
  document.addEventListener('pointerdown', closeWhenFocusLeaves);
  if (focusOut) document.addEventListener('focusin', closeWhenFocusLeaves);
  if (escape) document.addEventListener('keydown', closeOnEscape);
  return () => {
    document.removeEventListener('pointerdown', closeWhenFocusLeaves);
    document.removeEventListener('focusin', closeWhenFocusLeaves);
    document.removeEventListener('keydown', closeOnEscape);
  };
}

/**
 * Tutup panel saat pointer atau fokus berpindah ke luar container, atau saat Escape ditekan.
 * Listener hanya terpasang selama `open` bernilai true. Container boleh lebih dari satu ref
 * (field + daftar portal); focus-out dan Escape bisa dimatikan lewat `options`.
 *
 * Beda dengan `useOutsideDismiss`: berbasis ref (bukan selector) dan ikut menutup saat fokus
 * keyboard keluar (`focusin`), bukan hanya saat pointer ditekan di luar.
 */
export function useDismissOnOutside(
  open: boolean,
  containerRef: ContainerRef | ContainerRef[],
  onDismiss: () => void,
  options: DismissOnOutsideOptions = {},
) {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const containersRef = useRef(containerRef);
  containersRef.current = containerRef;
  const { focusOut = true, escape = true } = options;

  useEffect(() => {
    if (!open) return;
    return attachOutsideDismiss(
      () => {
        const refs = containersRef.current;
        return (Array.isArray(refs) ? refs : [refs]).map(ref => ref.current);
      },
      () => onDismissRef.current(),
      { focusOut, escape },
    );
  }, [open, focusOut, escape]);
}
