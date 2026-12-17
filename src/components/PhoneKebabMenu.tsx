import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';

export type PhoneMenuItem = { key: string; label: string; icon: ReactNode; onSelect: () => void; badge?: number };

/** HP: titik tiga tegak di ujung kanan baris tab; isinya aksi yang tidak dimuat di toolbar ponsel. */
export default function PhoneKebabMenu({ label, items }: { label: string; items: PhoneMenuItem[] }) {
  const pending = items.reduce((sum, item) => sum + (item.badge ?? 0), 0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<{ top: number; right: number } | null>(null);

  useEffect(() => {
    if (!anchor) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setAnchor(null); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [anchor]);

  if (!items.length) return null;
  const toggle = () => {
    if (anchor) return setAnchor(null);
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) setAnchor({ top: rect.bottom + 4, right: Math.max(8, window.innerWidth - rect.right) });
  };

  return (
    <div className="sticky right-0 ml-auto flex flex-none items-center bg-inherit sm:hidden">
      <button ref={buttonRef} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={!!anchor} onClick={toggle} className="relative flex h-10 w-10 items-center justify-center text-slate-700 hover:bg-black/5"><MoreVertical size={22} />{pending > 0 && <span aria-hidden="true" className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-orange-600" />}</button>
      {anchor && createPortal(
        <>
          <div className="fixed inset-0 z-[70]" onClick={() => setAnchor(null)} />
          <div role="menu" aria-label={label} style={{ top: anchor.top, right: anchor.right }} className="fixed z-[71] min-w-[200px] overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
            {items.map(item => (
              <button key={item.key} type="button" role="menuitem" onClick={() => { setAnchor(null); item.onSelect(); }} className="flex min-h-[44px] w-full items-center gap-3 px-4 text-left text-sm text-slate-800 hover:bg-slate-50">
                <span className="text-slate-500">{item.icon}</span>{item.label}{!!item.badge && <span className="ml-auto rounded-full bg-orange-600 px-2 py-0.5 text-xs font-semibold text-white">{item.badge}</span>}
              </button>
            ))}
          </div>
        </>,
        document.body,
      )}
    </div>
  );
}
