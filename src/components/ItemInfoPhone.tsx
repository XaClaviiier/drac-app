import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Camera, ChevronDown, History, ImagePlus, Pencil, X } from 'lucide-react';
import { useItemImageUpload } from '../hooks/useItemImageUpload';
import type { Item, ItemVehicleCompatibility } from '../types';
import { groupTwinRows, isUniversalCompatibility, type VehicleCatalogBrandOption } from '../lib/vehicleCompatibilityEditing';
import { vehicleCompatibilityDetails } from './VehicleCompatibilityPicker';

type WarehouseRow = { warehouse: { id: string; name: string }; quantity: number; available: number };

const numberFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 });

type Props = {
  item: Item;
  brandName?: string;
  warehouses: WarehouseRow[];
  vehicles: ItemVehicleCompatibility[];
  catalog: VehicleCatalogBrandOption[];
  /** Kosong = pengguna tidak boleh mengubah barang. */
  onEdit?: () => void;
  onHistory: () => void;
  /** Kosong = pengguna tidak boleh mengubah foto; kotak "Belum ada foto" tidak ditampilkan. */
  onImageChanged?: (imageUrl: string | null) => void;
};

const Field = ({ label, value, end }: { label: string; value: string; end?: boolean }) => (
  <div className={end ? 'text-right' : undefined}>
    <dt className="text-xs text-slate-500">{label}</dt>
    <dd className="mt-0.5 break-words text-sm font-medium text-slate-900">{value}</dd>
  </div>
);

/** Bagian yang bisa dilipat: judul + ringkasan di kiri, panah di kanan. */
function Fold({ title, summary, defaultOpen, children }: { title: string; summary?: string; defaultOpen: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return <section className="bg-white">
    <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)} className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 text-left">
      <span className="min-w-0"><span className="text-sm font-semibold text-slate-900">{title}</span>{summary && <span className="ml-2 text-xs text-slate-500">{summary}</span>}</span>
      <ChevronDown className={`h-5 w-5 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
    </button>
    {open && <div className="px-4 pb-4">{children}</div>}
  </section>;
}

/** HP: rincian barang baca saja; form baru terbuka lewat tombol Ubah. */
export default function ItemInfoPhone({ item, brandName, warehouses, vehicles, catalog, onEdit, onHistory, onImageChanged }: Props) {
  const upload = useItemImageUpload(item.id, imageUrl => onImageChanged?.(imageUrl));
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [viewing, setViewing] = useState(false);
  useEffect(() => {
    if (!viewing) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setViewing(false); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [viewing]);
  const fitting = vehicles.filter(row => row.fitmentStatus !== 'Rejected');
  const groups = groupTwinRows(fitting, catalog);
  const [showEmptyWarehouses, setShowEmptyWarehouses] = useState(false);
  const filledWarehouses = warehouses.filter(row => row.quantity !== 0);
  const emptyWarehouses = warehouses.filter(row => row.quantity === 0);
  const shownWarehouses = showEmptyWarehouses || !filledWarehouses.length ? warehouses : filledWarehouses;
  const stocked = item.type !== 'Jasa' && item.type !== 'Group';
  const total = warehouses.reduce((sum, row) => sum + row.quantity, 0);
  const available = warehouses.reduce((sum, row) => sum + row.available, 0);
  const hasReserved = warehouses.some(row => row.available !== row.quantity);
  const gridCols = hasReserved ? 'grid-cols-[minmax(0,1fr)_4.5rem_5.5rem]' : 'grid-cols-[minmax(0,1fr)_5.5rem]';

  return (
    <div className="space-y-2 bg-slate-100 pb-20 sm:hidden">
      {item.imageUrl ? <section className="bg-white">
        <button type="button" onClick={() => setViewing(true)} aria-label={`Lihat foto ${item.name} layar penuh`} className="block w-full bg-slate-50">
          <img src={item.imageUrl} alt="" className="h-52 w-full object-contain" />
        </button>
      </section> : onImageChanged && <section className="bg-white p-4">
        <div className="flex flex-col items-center gap-3 rounded border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center">
          <p className="text-sm text-slate-600">{upload.busy ? 'Mengunggah foto…' : 'Belum ada foto barang'}</p>
          <div className="flex gap-2">
            <button type="button" disabled={upload.busy} onClick={() => cameraRef.current?.click()} className="flex h-11 items-center gap-2 rounded bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"><Camera size={16} />Ambil foto</button>
            <button type="button" disabled={upload.busy} onClick={() => galleryRef.current?.click()} className="flex h-11 items-center gap-2 rounded border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"><ImagePlus size={16} />Galeri</button>
          </div>
          {upload.error && <p role="alert" className="text-sm text-red-700">{upload.error}</p>}
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={upload.pick} />
          <input ref={galleryRef} type="file" accept="image/*" hidden onChange={upload.pick} />
        </div>
      </section>}

      <section className="bg-white p-4">
        <h3 className="break-words text-base font-semibold text-slate-900">{item.name}</h3>
        <p className="mt-0.5 font-mono text-xs text-slate-500">{item.code}{item.barcode ? ` · ${item.barcode}` : ''}</p>
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-slate-200 pt-4">
          <Field label="Jenis Barang" value={item.type} />
          <Field label="Kategori" value={item.categoryName || '-'} end />
          <Field label="Merek" value={brandName || item.brand || '-'} />
          <Field label="Satuan" value={item.unit} end />
          <Field label="Harga Jual" value={`Rp ${item.sellingPrice.toLocaleString('id-ID')}`} />
          {stocked && <Field label="Total Stok" value={`${total} ${item.unit}`} end />}
        </dl>
      </section>

      {stocked && <Fold title="Stok per Gudang" summary={warehouses.length ? `${filledWarehouses.length} dari ${warehouses.length} gudang berisi` : undefined} defaultOpen>
        {warehouses.length ? <>
          <div role="table" aria-label="Stok per gudang" className="text-sm">
            <div role="row" className={`grid ${gridCols} gap-x-3 border-b border-slate-200 pb-1 text-xs font-medium text-slate-500`}>
              <span role="columnheader">Gudang</span>
              <span role="columnheader" className="text-right">Stok ({item.unit})</span>
              {hasReserved && <span role="columnheader" className="text-right">Dapat dijual</span>}
            </div>
            {shownWarehouses.map(row => <div key={row.warehouse.id} role="row" className={`grid ${gridCols} items-center gap-x-3 border-b border-slate-100 py-2.5`}>
              <span role="cell" className="min-w-0 break-words text-slate-700">{row.warehouse.name}</span>
              <span role="cell" className={`text-right font-medium tabular-nums ${row.quantity < 0 ? 'text-red-600' : row.quantity === 0 ? 'text-slate-400' : 'text-slate-900'}`}>{numberFormat.format(row.quantity)}</span>
              {hasReserved && <span role="cell" className={`text-right tabular-nums ${row.available < 0 ? 'text-red-600' : row.available === 0 ? 'text-slate-400' : 'text-slate-700'}`}>{numberFormat.format(row.available)}</span>}
            </div>)}
            <div role="row" className={`grid ${gridCols} gap-x-3 bg-slate-50 py-2.5 font-semibold text-slate-900`}>
              <span role="cell">Total</span>
              <span role="cell" className="text-right tabular-nums">{numberFormat.format(total)}</span>
              {hasReserved && <span role="cell" className="text-right tabular-nums">{numberFormat.format(available)}</span>}
            </div>
          </div>
          {filledWarehouses.length > 0 && emptyWarehouses.length > 0 && <button type="button" onClick={() => setShowEmptyWarehouses(value => !value)} className="mt-1 flex min-h-[44px] w-full items-center text-sm font-semibold text-blue-700">
            {showEmptyWarehouses ? 'Sembunyikan gudang kosong' : `+${emptyWarehouses.length} gudang kosong`}
          </button>}
        </> : <p className="text-sm text-slate-500">Belum ada gudang aktif.</p>}
      </Fold>}

      {stocked && <Fold title="Mobil yang Memakai" summary={groups.length ? `${groups.length} mobil` : undefined} defaultOpen={false}>
        {groups.length ? <ul className="divide-y divide-slate-100 text-sm">
          {groups.map(group => {
            const row = fitting[group[0]];
            const name = isUniversalCompatibility(row) ? 'Semua mobil' : group.map(i => `${fitting[i].brandName || 'Semua merek'} ${fitting[i].modelName || 'Semua model'}`).join(' / ');
            const details = vehicleCompatibilityDetails(row);
            return <li key={group[0]} className="py-2"><p className="break-words font-medium text-slate-900">{name}</p>{details && <p className="text-xs text-slate-600">{details}</p>}{row.fitmentStatus !== 'Verified' && <p className="text-xs text-amber-700">Perlu verifikasi</p>}</li>;
          })}
        </ul> : <p className="text-sm text-slate-500">Belum ada data mobil.</p>}
      </Fold>}

      <div className="fixed inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md gap-2 rounded-lg border border-slate-300 bg-white p-2 shadow-lg">
        <button type="button" onClick={onHistory} className="flex h-11 flex-1 items-center justify-center gap-2 rounded border border-slate-300 bg-white text-sm font-semibold text-slate-700">
          <History className="h-4 w-4" />Riwayat
        </button>
        {onEdit && <button type="button" onClick={onEdit} className="flex h-11 flex-1 items-center justify-center gap-2 rounded bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700">
          <Pencil className="h-4 w-4" />Ubah
        </button>}
      </div>

      {viewing && item.imageUrl && <div role="dialog" aria-modal="true" aria-label={`Foto ${item.name}`} className="fixed inset-0 z-[80] flex flex-col bg-black" onClick={() => setViewing(false)}>
        <div className="flex items-center justify-between gap-3 px-4 py-3 text-white">
          <p className="min-w-0 truncate text-sm font-semibold">{item.name}</p>
          <button type="button" autoFocus aria-label="Tutup foto" onClick={() => setViewing(false)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-white/10"><X size={22} /></button>
        </div>
        <img src={item.imageUrl} alt={`Foto ${item.name}`} className="min-h-0 w-full flex-1 object-contain" />
      </div>}
    </div>
  );
}
