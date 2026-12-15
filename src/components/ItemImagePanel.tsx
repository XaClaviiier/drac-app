import { useRef, useState } from 'react';
import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import { api } from '../lib/apiClient';
import useAccurateDialogs from '../hooks/useAccurateDialogs';
import { compressItemImage } from '../lib/itemImage';

type Props = {
  /** Kosong saat barang baru belum disimpan. */
  itemId?: string;
  imageUrl?: string | null;
  canEdit: boolean;
  onChanged: (imageUrl: string | null) => void;
};

/** Tab Gambar pada form barang: satu foto per barang, diperkecil otomatis sebelum diunggah. */
export default function ItemImagePanel({ itemId, imageUrl, canEdit, onChanged }: Props) {
  const { askAccurateConfirmation, accurateDialogs } = useAccurateDialogs();
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async (image: string | null) => {
    if (!itemId) return;
    const result = await api.update('items', `${itemId}/image`, { image });
    if (!result.success) throw new Error(result.message || 'Foto gagal disimpan');
    onChanged(result.data?.imageUrl ?? null);
  };

  const pick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      await send(await compressItemImage(file));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Foto gagal diproses');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!await askAccurateConfirmation({ title: 'Hapus Foto', message: 'Hapus foto barang ini?', confirmLabel: 'Hapus', destructive: true })) return;
    setBusy(true);
    setError('');
    try {
      await send(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Foto gagal dihapus');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[520px] rounded border border-slate-300 bg-white p-5 shadow-sm max-sm:min-h-0 max-sm:p-3">
      {accurateDialogs}
      <h4 className="mb-4 border-b border-slate-300 pb-2 text-lg font-medium text-blue-600">Gambar Barang</h4>
      {!itemId ? (
        <p className="rounded border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-slate-600">Simpan barang dulu, lalu foto bisa ditambahkan.</p>
      ) : (
        <div className="space-y-3">
          <div className="flex h-64 max-w-lg items-center justify-center overflow-hidden rounded border border-slate-300 bg-slate-50 max-sm:h-56">
            {imageUrl
              ? <img src={imageUrl} alt="Foto barang" className="h-full w-full object-contain" />
              : <span className="text-sm text-slate-500">Belum ada foto</span>}
          </div>
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => cameraRef.current?.click()} className="flex h-10 items-center gap-2 rounded bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 sm:hidden"><Camera size={16} />Ambil foto</button>
              <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="flex h-10 items-center gap-2 rounded border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"><ImagePlus size={16} />{imageUrl ? 'Ganti foto' : 'Pilih foto'}</button>
              {imageUrl && <button type="button" disabled={busy} onClick={() => void remove()} className="flex h-10 items-center gap-2 rounded border border-red-200 px-4 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"><Trash2 size={16} />Hapus</button>}
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={event => void pick(event)} />
              <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={event => void pick(event)} />
            </div>
          )}
          <p className="text-xs text-slate-500">{busy ? 'Memproses foto…' : 'Foto diperkecil otomatis (maks. 800 px, sekitar 100 KB) agar penyimpanan server hemat.'}</p>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        </div>
      )}
    </div>
  );
}
