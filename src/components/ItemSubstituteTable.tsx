import { useMemo, useState, type FocusEvent } from 'react';
import { X } from 'lucide-react';
import type { Item, ItemSubstitute } from '../types';
import { addSubstitute } from '../lib/itemSubstitutes';
import { matchesPartNumber } from '../lib/itemSearchRules';

type Props = { items: Item[]; itemId?: string; value: ItemSubstitute[]; onChange: (value: ItemSubstitute[]) => void };

const fieldClass = 'h-9 w-full rounded border border-slate-300 bg-white px-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-200';

export default function ItemSubstituteTable({ items, itemId, value, onChange }: Props) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<{ partNumber: string; substituteItemId?: string } | null>(null);
  const [fitType, setFitType] = useState<ItemSubstitute['fitType']>('Exact');
  const [notes, setNotes] = useState('');
  const query = search.trim().toLowerCase();
  const itemById = useMemo(() => new Map(items.map(item => [item.id, item])), [items]);
  const results = useMemo(() => {
    const added = new Set(value.map(row => row.substituteItemId));
    return items.filter(item => item.id !== itemId && !added.has(item.id) && item.type !== 'Jasa' && item.type !== 'Group' && item.isActive
      && (!query || item.code.toLowerCase().includes(query) || item.name.toLowerCase().includes(query) || matchesPartNumber(item, query)));
  }, [items, itemId, query, value]);

  const choose = (partNumber: string, substituteItemId?: string) => {
    const item = substituteItemId ? itemById.get(substituteItemId) : undefined;
    setPicked({ partNumber: partNumber.trim().toUpperCase(), substituteItemId });
    setSearch(item ? `${item.code} ${item.name}` : partNumber.trim().toUpperCase());
    setOpen(false);
  };
  const noteNeeded = fitType === 'Modify' && !notes.trim();
  const add = () => {
    if (!picked || noteNeeded) return;
    onChange(addSubstitute(value, { ...picked, fitType, notes: notes.trim() }, itemId));
    setPicked(null);
    setSearch('');
    setFitType('Exact');
    setNotes('');
  };
  const update = (index: number, patch: Partial<ItemSubstitute>) => onChange(value.map((row, i) => i === index ? { ...row, ...patch } : row));
  const closeOnBlur = (event: FocusEvent<HTMLDivElement>) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); };

  return <section className="mb-6 overflow-visible rounded border border-slate-300 bg-white">
    <div className="border-b border-slate-200 bg-slate-50 px-3 py-2">
      <h5 className="text-sm font-semibold text-slate-800">Part pengganti</h5>
      <p className="text-xs text-slate-600">Part lain yang bisa dipakai sebagai ganti barang ini. Barang di master otomatis mendapat pasangan baliknya, berstatus Perlu verifikasi.</p>
    </div>
    <div className="grid gap-2 p-3 lg:grid-cols-[minmax(0,2fr)_12rem_minmax(0,2fr)_auto]">
    <div className="relative" onBlur={closeOnBlur}>
      <input value={search} onChange={event => { setSearch(event.target.value); setPicked(null); setOpen(true); }} onFocus={() => setOpen(true)}
        onKeyDown={event => { if (event.key === 'Escape') setOpen(false); if (event.key === 'Enter') event.preventDefault(); }}
        placeholder="Cari kode, nama, atau nomor part" aria-label="Cari part pengganti" className={fieldClass} />
      {open && <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded border border-slate-300 bg-white shadow-xl">
        {results.slice(0, 50).map(item => <button type="button" key={item.id} onClick={() => choose(item.code, item.id)} className="flex w-full items-baseline justify-between gap-3 border-b border-slate-100 px-3 py-2 text-left text-sm hover:bg-blue-50">
          <span className="min-w-0 truncate"><span className="font-mono text-xs text-blue-700">{item.code}</span> <b className="font-semibold text-slate-800">{item.name}</b></span>
          <span className="shrink-0 text-xs tabular-nums text-slate-600">Stok {item.stock}</span>
        </button>)}
        {results.length > 50 && <p className="px-3 py-2 text-xs text-slate-500">50 dari {results.length} barang. Ketik untuk mempersempit.</p>}
        {!results.length && !query && <p className="px-3 py-3 text-center text-xs text-slate-500">Tidak ada barang lain untuk dipilih.</p>}
        {query && !results.some(item => item.code.toLowerCase() === query) && <button type="button" onClick={() => choose(search)} className="block w-full px-3 py-2 text-left text-sm text-blue-700 hover:bg-blue-50">
          Pakai "<span className="font-mono">{search.trim().toUpperCase()}</span>" sebagai nomor part (belum ada di master barang)
        </button>}
      </div>}
    </div>
    <select value={fitType} onChange={event => setFitType(event.target.value as ItemSubstitute['fitType'])} aria-label="Kesesuaian part baru" className={fieldClass}>
      <option value="Exact">Sama persis</option><option value="Modify">Perlu penyesuaian</option>
    </select>
    <input value={notes} maxLength={500} onChange={event => setNotes(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); add(); } }}
      aria-label="Catatan part baru" placeholder={fitType === 'Modify' ? 'Catatan wajib, contoh: kabel disambung' : 'Catatan'} className={fieldClass} />
    <button type="button" onClick={add} disabled={!picked || noteNeeded} className="h-9 rounded bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:bg-slate-300">Tambah</button>
    </div>
    {value.length > 0 && <div className="overflow-x-auto border-t border-slate-200"><table className="w-full min-w-[900px] table-fixed text-left text-sm">
      <colgroup><col className="w-40" /><col /><col className="w-16" /><col className="w-52" /><col className="w-[32%]" /><col className="w-14" /></colgroup>
      <thead className="bg-slate-100 text-slate-600"><tr>{['Kode / No. Part', 'Nama Barang', 'Stok', 'Kesesuaian', 'Catatan'].map(label => <th key={label} scope="col" className="px-3 py-2">{label}</th>)}<th scope="col" className="px-3 py-2"><span className="sr-only">Hapus</span></th></tr></thead>
      <tbody className="divide-y divide-slate-200">{value.map((row, index) => {
        const item = row.substituteItemId ? itemById.get(row.substituteItemId) : undefined;
        const code = item?.code || row.partNumber;
        const noteMissing = row.fitType === 'Modify' && !row.notes?.trim();
        return <tr key={row.substituteItemId || row.partNumber}>
          <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-slate-800">{code}</td>
          <td className="px-3 py-2 text-slate-800">{item?.name || <span className="text-slate-500">Belum ada di master barang</span>}</td>
          <td className="px-3 py-2 tabular-nums text-slate-700">{item ? item.stock : '—'}</td>
          <td className="px-3 py-2"><select value={row.fitType} onChange={event => update(index, { fitType: event.target.value as ItemSubstitute['fitType'] })} aria-label={`Kesesuaian ${code}`}
            className={`h-9 w-full rounded px-2 text-sm font-semibold ${row.fitType === 'Exact' ? 'bg-emerald-50 text-emerald-800' : row.fitType === 'Modify' ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
            {row.fitType === 'Unchecked' && <option value="Unchecked">Perlu verifikasi</option>}
            <option value="Exact">Sama persis</option><option value="Modify">Perlu penyesuaian</option>
          </select></td>
          <td className="px-3 py-2"><input value={row.notes || ''} maxLength={500} onChange={event => update(index, { notes: event.target.value })} aria-label={`Catatan ${code}`} aria-invalid={noteMissing}
            placeholder={row.fitType === 'Modify' ? 'Wajib diisi, contoh: kabel kurang panjang, disambung' : 'Opsional'} className={`${fieldClass} ${noteMissing ? 'border-amber-500' : ''}`} /></td>
          <td className="px-3 py-2 text-right"><button type="button" onClick={() => onChange(value.filter((_, i) => i !== index))} aria-label={`Hapus part pengganti ${code}`} title="Hapus part pengganti" className="rounded p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="h-4 w-4" /></button></td>
        </tr>;
      })}</tbody>
    </table></div>}
    {!value.length && <p className="border-t border-slate-200 px-3 py-5 text-center text-xs text-slate-500">Belum ada part pengganti.</p>}
  </section>;
}
