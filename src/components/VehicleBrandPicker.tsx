import { useState, type FocusEvent } from 'react';
import { Search, X } from 'lucide-react';

type Brand = { id: string; name: string; itemCode?: string; isActive: boolean };

type Props = {
  brands: Brand[];
  /** Urutan merek yang akan disimpan; yang pertama menjadi merek utama. */
  orderedIds: string[];
  /** Merek yang dipilih tangan, hanya ini yang bisa dihapus di sini. */
  pickedIds: string[];
  onChange: (pickedIds: string[]) => void;
  /** Chip pertama menentukan kode hanya saat barang baru. */
  marksCodeBrand: boolean;
};

/** Daftar merek kendaraan barang: dari Kendaraan yang Cocok, ditambah pilihan tangan. */
export default function VehicleBrandPicker({ brands, orderedIds, pickedIds, onChange, marksCodeBrand }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const options = brands.filter(brand => brand.isActive && !pickedIds.includes(brand.id) && brand.name.toLowerCase().includes(query.trim().toLowerCase()));
  const close = () => { setOpen(false); setQuery(''); };
  const closeOnBlur = (event: FocusEvent<HTMLDivElement>) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close(); };

  return <div className="relative min-w-0" onBlur={closeOnBlur} onKeyDown={event => { if (event.key === 'Escape') close(); }}>
    <div className="flex min-h-9 flex-wrap items-center gap-1 rounded border border-slate-300 bg-white py-1 pl-2 pr-10">
      {orderedIds.map((id, index) => {
        const brand = brands.find(row => row.id === id);
        if (!brand) return null;
        const main = marksCodeBrand && index === 0;
        return <span key={id} title={main ? 'Merek utama untuk kode barang' : pickedIds.includes(id) ? 'Merek tambahan' : 'Dari Kendaraan yang Cocok'} className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs ${main ? 'border-blue-300 bg-blue-50 text-blue-800' : 'border-slate-300 bg-slate-50 text-slate-700'}`}>
          {brand.name}{main && brand.itemCode ? ` (${brand.itemCode.padStart(2, '0')})` : ''}
          {pickedIds.includes(id) && <button type="button" aria-label={`Hapus ${brand.name}`} onClick={() => onChange(pickedIds.filter(row => row !== id))} className="text-slate-500 hover:text-red-600"><X className="h-3 w-3" /></button>}
        </span>;
      })}
      {!orderedIds.length && <span className="text-xs text-slate-500">Cari atau pilih merek kendaraan</span>}
      <button type="button" id="item-vehicle-brand" onClick={() => setOpen(value => !value)} aria-expanded={open} title="Cari merek kendaraan" aria-label="Cari merek kendaraan" className="absolute right-1 top-1 flex h-7 w-8 items-center justify-center text-slate-700"><Search className="h-4 w-4" /></button>
    </div>
    {open && <div className="absolute left-0 right-0 top-full z-40 mt-1 rounded border border-slate-300 bg-white p-2 shadow-xl">
      <input autoFocus value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} placeholder="Ketik nama merek" aria-label="Cari nama merek kendaraan" className="mb-2 h-8 w-full rounded border border-slate-300 px-2 text-sm" />
      <div className="max-h-44 overflow-y-auto">
        {options.map(brand => <button type="button" key={brand.id} onClick={() => { onChange([...pickedIds, brand.id]); close(); }} className="flex w-full items-center justify-between gap-3 rounded px-3 py-2 text-left text-sm hover:bg-blue-50">
          <span>{brand.name}</span>{brand.itemCode && <span className="text-xs tabular-nums text-slate-500">{brand.itemCode.padStart(2, '0')}</span>}
        </button>)}
        {!options.length && <p className="px-3 py-4 text-center text-xs text-slate-500">Tidak ada merek lain.</p>}
      </div>
    </div>}
  </div>;
}
