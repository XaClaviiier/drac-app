import { useState } from 'react';
import { api } from '../lib/apiClient';
import { compressItemImage } from '../lib/itemImage';

/**
 * Unggah atau hapus foto barang: foto diperkecil dulu, lalu disimpan ke server.
 * Dipakai tab Gambar di form dan rincian barang di HP.
 */
export function useItemImageUpload(itemId: string | undefined, onChanged: (imageUrl: string | null) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async (image: string | null) => {
    if (!itemId) return;
    const result = await api.update('items', `${itemId}/image`, { image });
    if (!result.success) throw new Error(result.message || 'Foto gagal disimpan');
    onChanged(result.data?.imageUrl ?? null);
  };

  const run = async (task: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void run(async () => send(await compressItemImage(file)), 'Foto gagal diproses');
  };

  const clear = () => run(() => send(null), 'Foto gagal dihapus');

  return { busy, error, pick, clear };
}
