import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { isTopmostDialog } from '../../lib/dialogStack';
import { useDialogFocus } from '../../hooks/useDialogFocus';

/**
 * Kerangka dialog bersama bergaya Accurate. Satu skala z-index, satu perilaku
 * Esc, dan atribut aksesibilitas yang sama untuk semua dialog.
 * Sengaja TIDAK memakai portal: gaya field global di src/index.css berlaku
 * hanya untuk elemen di dalam #root.
 */
const LAYER_CLASS = {
  dialog: 'z-[60]',
  nested: 'z-[80]',
  alert: 'z-[100]',
} as const;

const SIZE_CLASS = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
} as const;

/**
 * Sheet layar penuh: batas lebar baru berlaku mulai layar sm. Di HP, max-sm:!max-w-none
 * menimpa aturan global .fixed.inset-0 > div (index.css) agar sheet benar-benar selebar layar.
 */
const SHEET_SIZE_CLASS: Record<keyof typeof SIZE_CLASS, string> = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
};

export type ModalProps = {
  title: string;
  subtitle?: string;
  onClose: () => void;
  size?: keyof typeof SIZE_CLASS;
  layer?: keyof typeof LAYER_CLASS;
  /** Saat sibuk, tombol tutup dan Esc dimatikan. */
  busy?: boolean;
  closeOnEscape?: boolean;
  /** Di HP tampil sebagai sheet layar penuh (form panjang); dialog biasa mulai layar sm. */
  fullScreenOnMobile?: boolean;
  footer?: ReactNode;
  children: ReactNode;
};

export default function Modal({
  title,
  subtitle,
  onClose,
  size = 'md',
  layer = 'dialog',
  busy = false,
  closeOnEscape = true,
  fullScreenOnMobile = false,
  footer,
  children,
}: ModalProps) {
  const titleId = useId();
  const overlayRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useDialogFocus(true, panelRef);

  useEffect(() => {
    if (!closeOnEscape) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy && isTopmostDialog(overlayRef.current)) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [busy, closeOnEscape, onClose]);

  return (
    <div
      ref={overlayRef}
      className={`fixed inset-0 ${LAYER_CLASS[layer]} flex justify-center bg-black/50 ${fullScreenOnMobile ? 'items-stretch p-0 sm:items-center sm:p-4' : 'items-center p-3 sm:p-4'}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`flex w-full flex-col overflow-hidden bg-white shadow-2xl outline-none ${fullScreenOnMobile ? `${SHEET_SIZE_CLASS[size]} max-sm:!max-w-none h-[100dvh] max-h-[100dvh] sm:h-auto sm:max-h-[90vh] sm:rounded-md` : `${SIZE_CLASS[size]} max-h-[90vh] rounded-md`}`}
      >
        <header className="flex items-start justify-between gap-3 bg-[var(--app-dialog-header)] px-5 py-3 text-white">
          <div className="min-w-0">
            <h3 id={titleId} className="truncate text-base font-semibold">{title}</h3>
            {subtitle && <p className="text-sm text-white/80">{subtitle}</p>}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded p-1 hover:bg-white/10 disabled:cursor-wait disabled:opacity-50"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        {footer && <footer className="border-t border-gray-200 px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}
