import { useEffect, useState } from 'react';

/** Teks, fokus, dan indikator "mencari" pada kolom cari barang/jasa di editor WO. */
export default function useWorkOrderServiceSearch() {
  const [serviceSearch, setServiceSearch] = useState('');
  const [serviceSearchFocused, setServiceSearchFocused] = useState(false);
  const [isServiceSearching, setIsServiceSearching] = useState(false);

  // Indikator singkat agar pengguna melihat daftar sedang diperbarui saat mengetik.
  useEffect(() => {
    if (!serviceSearch.trim()) {
      setIsServiceSearching(false);
      return;
    }
    setIsServiceSearching(true);
    const timer = window.setTimeout(() => setIsServiceSearching(false), 180);
    return () => window.clearTimeout(timer);
  }, [serviceSearch]);

  return { serviceSearch, setServiceSearch, serviceSearchFocused, setServiceSearchFocused, isServiceSearching };
}
