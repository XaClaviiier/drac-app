import { useEffect, useRef } from 'react';
import { Edit, Trash2, X } from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { isTopmostDialog } from '../../lib/dialogStack';
import type { ServiceLineMasterDetails } from '../../lib/serviceLineMaster';
import type { Item, ItemVehicleCompatibility } from '../../types';

export type ServiceEditorDraft = { id: string; qty: string; price: string; description: string };
export type ServiceEditorTab = 'details' | 'info';

type ServiceEditorDialogProps = {
  code: string;
  receiptName: string;
  master?: Pick<Item, 'type'> & Partial<Pick<Item, 'barcode' | 'categoryName'>>;
  details: ServiceLineMasterDetails;
  compatibilityLabel: (row: ItemVehicleCompatibility) => string;
  technician: string;
  /** Baris isi paket historis yang tersimpan pada WO. */
  members: Array<{ id: string; code: string; name: string; qty: number }>;
  draft: ServiceEditorDraft;
  tab: ServiceEditorTab;
  readOnly: boolean;
  /** Harga dikunci (WO Gratis / Goodwill). */
  priceLocked: boolean;
  onDraftChange: (patch: Partial<Omit<ServiceEditorDraft, 'id'>>) => void;
  onTabChange: (tab: ServiceEditorTab) => void;
  onClose: () => void;
  onSave: () => void;
  onRemove: () => void;
};

/**
 * Editor rincian barang/jasa WO. TERKUNCI: lihat docs/standards/WORK_ORDER_UI_LOCK.md
 * (versi wo-item-editor-accurate-2026-12-10) sebelum mengubah struktur atau ukuran.
 */
export default function ServiceEditorDialog({
  code, receiptName, master, details, compatibilityLabel, technician, members, draft, tab, readOnly, priceLocked,
  onDraftChange, onTabChange, onClose, onSave, onRemove,
}: ServiceEditorDialogProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  useDialogFocus(true, panelRef);
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isTopmostDialog(overlayRef.current)) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
      <div ref={overlayRef} data-wo-service-editor className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 sm:items-center sm:p-3" role="dialog" aria-modal="true" aria-label={`Edit rincian ${receiptName}`}>
        <section ref={panelRef} tabIndex={-1} className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-xl bg-white shadow-2xl outline-none sm:rounded-lg">
          <header className="flex items-center justify-between bg-[var(--app-dialog-header)] px-4 py-2.5 text-white">
            <div className="flex min-w-0 items-center gap-2">
              <Edit className="h-5 w-5 flex-shrink-0" />
              <div className="min-w-0">
                <h3 className="truncate font-semibold">Rincian Barang / Jasa</h3>
                <p className="truncate text-xs text-blue-100">{code} · {receiptName}</p>
              </div>
            </div>
            <button type="button" onClick={onClose} className="rounded p-1 hover:bg-white/10" aria-label="Tutup rincian"><X className="h-5 w-5" /></button>
          </header>
          <div className="flex border-b border-gray-300 px-3 pt-1 text-sm" role="tablist" aria-label="Bagian rincian barang atau jasa">
            <button
              type="button"
              role="tab"
              data-wo-service-editor-tab="details"
              aria-selected={tab === 'details'}
              onClick={() => onTabChange('details')}
              className={`border-b-2 px-3 py-2 font-medium ${tab === 'details' ? 'border-red-500 text-red-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
            >
              Rincian
            </button>
            <button
              type="button"
              role="tab"
              data-wo-service-editor-tab="info"
              aria-selected={tab === 'info'}
              onClick={() => onTabChange('info')}
              className={`border-b-2 px-4 py-2 font-medium ${tab === 'info' ? 'border-red-500 text-red-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
            >
              Info lainnya
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3 text-sm sm:p-4">
            {readOnly && (
              <div className="mb-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Rincian ditampilkan dalam mode lihat karena WO terkunci atau berada di cabang lain.
              </div>
            )}
            {tab === 'details' ? (
              <div data-wo-service-editor-summary className="grid grid-cols-[112px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2 sm:grid-cols-[168px_minmax(0,1fr)] sm:gap-x-3">
                <span className="text-xs text-gray-600 sm:text-sm">Kode #</span>
                <div className="flex h-9 max-sm:h-11 min-w-0 items-center justify-between gap-2 rounded border border-gray-300 bg-gray-50 px-3">
                  <span title={`Kode ${code}`} className="min-w-0 truncate font-mono font-semibold text-cyan-700">{code}</span>
                  {master?.type === 'Persediaan' ? (
                    <span className="flex-none text-xs text-gray-500">Bisa dijual: <b className={typeof details.sellableStock === 'number' && details.sellableStock > 0 ? 'text-emerald-700' : 'text-amber-700'}>{typeof details.sellableStock === 'number' ? details.sellableStock.toLocaleString('id-ID') : '—'}</b></span>
                  ) : (
                    <span className="flex-none rounded bg-slate-200 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700">{master?.type || 'Manual'}</span>
                  )}
                </div>
                <span className="text-xs text-gray-600 sm:text-sm">Nama Barang / Jasa</span>
                <div title={details.masterName} className="flex h-9 max-sm:h-11 min-w-0 items-center truncate rounded border border-gray-300 bg-gray-50 px-3 font-medium text-gray-800">{details.masterName}</div>
                <label htmlFor="wo-service-description" className="text-xs text-gray-600 sm:text-sm">Keterangan baris</label>
                <input
                  id="wo-service-description"
                  value={draft.description}
                  onChange={(event) => onDraftChange({ description: event.target.value })}
                  disabled={readOnly}
                  placeholder="Keterangan tambahan (opsional)"
                  className="h-9 max-sm:h-11 min-w-0 rounded border border-gray-300 bg-white px-3 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-600"
                />
                <label htmlFor="wo-service-qty" className="text-xs text-gray-600 sm:text-sm">Kuantitas</label>
                <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_96px] gap-2">
                  <input
                    id="wo-service-qty"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="1"
                    value={draft.qty}
                    onChange={(event) => onDraftChange({ qty: event.target.value })}
                    disabled={readOnly}
                    className="h-9 max-sm:h-11 min-w-0 rounded border border-gray-300 px-3 text-right tabular-nums outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <div title="Satuan dari Master Barang & Jasa" className="flex h-9 max-sm:h-11 items-center justify-center truncate rounded border border-gray-300 bg-gray-50 px-2 text-center font-semibold uppercase text-gray-700">{details.unit}</div>
                </div>
                <label htmlFor="wo-service-price" className="text-xs text-gray-600 sm:text-sm">@Harga</label>
                <div className="flex h-9 max-sm:h-11 min-w-0 rounded border border-gray-300 bg-white focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500">
                  <span className="flex w-11 flex-none items-center justify-center border-r border-gray-200 text-gray-500">Rp</span>
                  <input
                    id="wo-service-price"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={draft.price}
                    readOnly={priceLocked}
                    onChange={(event) => onDraftChange({ price: event.target.value })}
                    disabled={readOnly}
                    className="min-w-0 flex-1 px-3 text-right tabular-nums outline-none disabled:bg-gray-100 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                </div>
                <span className="text-xs text-gray-600 sm:text-sm">Total Harga</span>
                <strong className="flex h-9 max-sm:h-11 items-center justify-end rounded border border-gray-300 bg-gray-50 px-3 text-base tabular-nums">
                  Rp {(Math.max(1, Math.round(Number(draft.qty) || 1)) * Math.max(0, Number(draft.price) || 0)).toLocaleString('id-ID')}
                </strong>
              </div>
            ) : (
              <div data-wo-service-editor-info className="space-y-3">
                <p className="rounded border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">Informasi barang berasal dari Master Barang & Jasa saat ini. Isi paket mengikuti baris historis pada WO.</p>
                <div className="grid grid-cols-[112px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2 sm:grid-cols-[168px_minmax(0,1fr)] sm:gap-x-3">
                  <span className="text-xs text-gray-600 sm:text-sm">Barcode</span>
                  <div title={`Barcode ${master?.barcode?.trim() || 'belum tersedia'}`} className="flex h-9 max-sm:h-11 min-w-0 items-center truncate rounded border border-gray-300 bg-gray-50 px-3 font-mono text-gray-700">{master?.barcode?.trim() || '—'}</div>
                  <span className="text-xs text-gray-600 sm:text-sm">Jenis / Kategori</span>
                  <div className="flex min-h-9 min-w-0 items-center gap-2 rounded border border-gray-300 bg-gray-50 px-3">
                    <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700">{master?.type || 'Manual'}</span>
                    <span className="min-w-0 truncate text-gray-700">{master?.categoryName || 'Tanpa kategori'}</span>
                  </div>
                  <span className="text-xs text-gray-600 sm:text-sm">Gudang / Stok</span>
                  <div className="min-w-0 rounded border border-gray-300 bg-gray-50 px-3 py-2">
                    <p className="truncate text-gray-700">{details.warehouseLabel}</p>
                    {master?.type === 'Persediaan' && (
                      <p className="mt-0.5 text-xs text-gray-500">Stok cabang <b className="text-gray-700">{details.hasBranchStock && typeof details.stock === 'number' ? `${details.stock.toLocaleString('id-ID')} ${details.unit}` : '—'}</b> · Bisa dijual <b className={typeof details.sellableStock === 'number' && details.sellableStock > 0 ? 'text-emerald-700' : 'text-amber-700'}>{typeof details.sellableStock === 'number' ? `${details.sellableStock.toLocaleString('id-ID')} ${details.unit}` : '—'}</b></p>
                    )}
                  </div>
                  <span className="text-xs text-gray-600 sm:text-sm">Penjual / Teknisi</span>
                  <div className="flex min-h-9 items-center rounded border border-gray-300 bg-gray-50 px-3 text-gray-700">{technician}</div>
                  <span className="self-start pt-2 text-xs text-gray-600 sm:text-sm">Kecocokan Kendaraan</span>
                  <div className="max-h-28 space-y-1 overflow-y-auto rounded border border-gray-300 bg-gray-50 px-3 py-2 text-xs text-gray-700">
                    {details.compatibilities.length > 0 ? details.compatibilities.map(row => (
                      <p key={compatibilityLabel(row)}>{compatibilityLabel(row)}</p>
                    )) : <p className="text-gray-500">Belum ditentukan di Master Barang & Jasa</p>}
                  </div>
                </div>
                {members.length > 0 && (
                  <div className="rounded border border-purple-200 bg-purple-50 p-3">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-purple-700">Isi Paket</p>
                    <div className="space-y-1 text-xs text-slate-700">
                      {members.map(member => (
                        <p key={member.id}><span className="font-mono text-purple-600">{member.code}</span> · {member.name} ×{member.qty}</p>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          <footer className="flex items-center justify-between gap-3 border-t border-gray-300 p-3 sm:px-4">
            {!readOnly ? (
              <button type="button" onClick={onRemove} className="inline-flex h-9 max-sm:h-11 items-center gap-2 rounded border border-red-300 px-3 font-semibold text-red-700 hover:bg-red-50"><Trash2 className="h-4 w-4" /> Hapus Baris</button>
            ) : <span />}
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="h-9 max-sm:h-11 rounded border border-gray-300 px-4 font-semibold text-gray-700 hover:bg-gray-50">{readOnly ? 'Tutup' : 'Batal'}</button>
              {!readOnly && <button type="button" onClick={onSave} className="h-9 max-sm:h-11 rounded bg-blue-800 px-4 font-semibold text-white hover:bg-blue-700">Simpan Rincian</button>}
            </div>
          </footer>
        </section>
      </div>
  );
}
