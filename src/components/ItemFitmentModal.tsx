import type { ReactNode } from 'react';
import { X } from 'lucide-react';

type Props = {
  title: string;
  onApply: () => void;
  onCancel: () => void;
  children: ReactNode;
  /** Lapisan overlay; naikkan bila modal dibuka dari modal lain. */
  layerClass?: string;
};

/**
 * Bingkai modal untuk mengelola part pengganti atau kendaraan yang cocok dari tab Umum.
 * Isi diedit sebagai draf; Terapkan menyalinnya ke form barang, yang baru tersimpan lewat tombol Simpan.
 * Modal "Isi manual" milik picker kendaraan berada di dalam overlay ini, jadi selalu tampil di atasnya.
 */
export default function ItemFitmentModal({ title, onApply, onCancel, children, layerClass = 'z-[70]' }: Props) {
  return <div className={`fixed inset-0 ${layerClass} flex items-center justify-center bg-slate-950/40 p-4`} role="dialog" aria-modal="true" aria-label={title}>
    <div className="flex max-h-[calc(100dvh-2rem)] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-2xl">
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
        <h4 className="text-base font-semibold text-slate-900">{title}</h4>
        <button type="button" onClick={onCancel} className="rounded p-1 text-slate-500 hover:bg-slate-200" aria-label="Tutup"><X className="h-5 w-5" /></button>
      </div>
      <div className="min-h-[320px] flex-1 overflow-y-auto p-5">{children}</div>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3">
        <p className="text-xs text-slate-600">Perubahan tersimpan setelah barang disimpan.</p>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="h-9 rounded border border-slate-300 bg-white px-4 text-sm text-slate-700 hover:bg-slate-100">Batal</button>
          <button type="button" onClick={onApply} className="h-9 rounded bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700">Terapkan</button>
        </div>
      </div>
    </div>
  </div>;
}
