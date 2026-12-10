import { Edit, X } from 'lucide-react';

export type LinkedServiceDetailTab = 'detail' | 'info' | 'defer';

type LinkedServiceDetailDialogProps = {
  title: string;
  code: string;
  name: string;
  qty: number;
  unitLabel: string;
  categoryName: string;
  brand: string;
  compatibilityText: string;
  description: string;
  canOpenMaster: boolean;
  tab: LinkedServiceDetailTab;
  onTabChange: (tab: LinkedServiceDetailTab) => void;
  onOpenMaster: () => void;
  onClose: () => void;
};

const TABS: Array<{ id: LinkedServiceDetailTab; label: string; padding: string }> = [
  { id: 'detail', label: 'Rincian Barang', padding: 'px-3' },
  { id: 'info', label: 'Info lainnya', padding: 'px-4' },
  { id: 'defer', label: 'Penangguhan', padding: 'px-4' },
];

const READONLY_BOX = 'rounded border border-gray-300 bg-gray-50 px-3 py-2';

/** Rincian barang/jasa dari satu baris WO (tampilan baca saja). */
export default function LinkedServiceDetailDialog({
  title,
  code,
  name,
  qty,
  unitLabel,
  categoryName,
  brand,
  compatibilityText,
  description,
  canOpenMaster,
  tab,
  onTabChange,
  onOpenMaster,
  onClose,
}: LinkedServiceDetailDialogProps) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-3" role="dialog" aria-modal="true" aria-label={title}>
      <section className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col overflow-hidden rounded-lg bg-white shadow-2xl">
        <header className="flex items-center justify-between bg-[var(--app-dialog-header)] px-4 py-3 text-white">
          <div className="flex items-center gap-2"><Edit className="h-5 w-5" /><h3 className="font-semibold">Rincian Barang</h3></div>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-white/10" aria-label="Tutup"><X className="h-5 w-5" /></button>
        </header>
        <div className="flex border-b border-gray-300 px-3 pt-2 text-sm">
          {TABS.map(item => (
            <button key={item.id} type="button" onClick={() => onTabChange(item.id)} className={`${item.padding} py-2 ${tab === item.id ? 'border-b-2 border-red-500 font-medium text-red-600' : 'text-gray-500'}`}>{item.label}</button>
          ))}
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5 text-sm">
          {tab === 'detail' && (
            <div className="grid grid-cols-[150px_minmax(0,1fr)] items-center gap-3">
              <span>Kode #</span>
              <button type="button" onClick={onOpenMaster} disabled={!canOpenMaster} className="w-fit font-mono font-semibold text-cyan-600 hover:underline disabled:cursor-default disabled:no-underline">{code}</button>
              <span>Nama Barang</span><div className="rounded border border-gray-300 bg-white px-3 py-2 font-medium shadow-sm">{name}</div>
              <span>Kuantitas</span><div className="flex items-center justify-end rounded border border-gray-300 bg-white px-3 py-2 tabular-nums">{qty}</div>
              <span>Satuan</span><div className={READONLY_BOX}>{unitLabel}</div>
            </div>
          )}
          {tab === 'info' && (
            <div className="grid grid-cols-[150px_minmax(0,1fr)] items-center gap-3">
              <span>Kategori</span><div className={READONLY_BOX}>{categoryName}</div>
              <span>Merek</span><div className={READONLY_BOX}>{brand}</div>
              <span>Kecocokan</span><div className={`${READONLY_BOX} text-xs`}>{compatibilityText}</div>
              <span>Keterangan</span><div className={READONLY_BOX}>{description}</div>
            </div>
          )}
          {tab === 'defer' && <p className="rounded border border-amber-200 bg-amber-50 p-4 text-amber-800">Penangguhan digunakan untuk mencatat barang yang membutuhkan tindak lanjut.</p>}
        </div>
        <footer className="flex justify-end border-t border-gray-300 p-4">
          <button type="button" onClick={onClose} className="rounded bg-blue-800 px-6 py-2 font-semibold text-white hover:bg-blue-700">Lanjut</button>
        </footer>
      </section>
    </div>
  );
}
