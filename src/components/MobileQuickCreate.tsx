import { useEffect, useRef } from "react";
import { Banknote, Building2, FileText, PackagePlus, Wrench, X, type LucideIcon } from "lucide-react";
import type { Permission } from "../types";

type QuickAction = { label: string; hint: string; path: string; perm: Permission; icon: LucideIcon; tone: string };

export const quickCreateActions: QuickAction[] = [
  { label: "Order Kerja Baru", hint: "Daftarkan kendaraan masuk", path: "/workorders?new=1", perm: "wo:create", icon: Wrench, tone: "bg-orange-100 text-orange-700" },
  { label: "Faktur Penjualan", hint: "Faktur tanpa Order Kerja", path: "/invoices?new=1", perm: "invoice:create", icon: FileText, tone: "bg-emerald-100 text-emerald-700" },
  { label: "Terima Pembayaran", hint: "Catat pelunasan faktur", path: "/customer-payments?new=1", perm: "payment:create", icon: Banknote, tone: "bg-sky-100 text-sky-700" },
  { label: "Terima Barang", hint: "Penerimaan dari supplier", path: "/receipts/new", perm: "receipt:create", icon: PackagePlus, tone: "bg-rose-100 text-rose-700" },
];

type Props = {
  hasPermission: (perm: Permission) => boolean;
  /** Semua Cabang hanya untuk melihat data; dokumen baru butuh satu cabang. */
  needsBranch: boolean;
  onPickBranch: () => void;
  onNavigate: (path: string) => void;
  onClose: () => void;
};

/** Lembar aksi cepat dari tombol Buat di bar bawah mobile. */
export default function MobileQuickCreate({ hasPermission, needsBranch, onPickBranch, onNavigate, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const actions = quickCreateActions.filter(action => hasPermission(action.perm));

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return <dialog ref={dialog} aria-labelledby="mobile-create-title" onCancel={onClose}
    onClick={event => { if (event.target === dialog.current) onClose(); }}
    className="fixed inset-x-0 bottom-0 top-auto m-0 mx-auto max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border-0 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/50 lg:hidden">
    <div className="px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-4">
      <div className="flex items-center justify-between">
        <h2 id="mobile-create-title" className="text-base font-bold">Buat baru</h2>
        <button type="button" aria-label="Tutup" onClick={onClose} className="grid size-11 place-items-center rounded-xl text-slate-600 active:bg-slate-100"><X size={20} /></button>
      </div>
      {needsBranch && <div className="mt-2 flex items-center gap-3 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
        <Building2 size={18} className="shrink-0" />
        <span className="min-w-0 flex-1">Pilih satu cabang dulu. Semua Cabang hanya untuk melihat data.</span>
        <button type="button" onClick={onPickBranch} className="min-h-11 shrink-0 rounded-lg px-3 font-semibold text-amber-900 underline">Pilih</button>
      </div>}
      {actions.length === 0
        ? <p className="py-8 text-center text-sm text-slate-600">Akun ini tidak punya hak membuat dokumen.</p>
        : <ul className="mt-2 divide-y divide-slate-100">
          {actions.map(action => <li key={action.path}>
            <button type="button" disabled={needsBranch} onClick={() => onNavigate(action.path)}
              className="flex min-h-16 w-full items-center gap-3 py-2 text-left active:bg-slate-50 disabled:opacity-40">
              <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${action.tone}`}><action.icon size={21} /></span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{action.label}</span>
                <span className="block text-xs text-slate-600">{action.hint}</span>
              </span>
            </button>
          </li>)}
        </ul>}
    </div>
  </dialog>;
}
