import { useInsertionEffect } from 'react';

/**
 * Selama active bernilai true, menutup atau memuat ulang tab browser
 * memunculkan peringatan bawaan browser (teks pesannya diatur browser).
 */
export function useBeforeUnloadWarning(active: boolean) {
  // useInsertionEffect tetap terpasang saat halaman disembunyikan (tab lain aktif),
  // sehingga draf di tab tersembunyi masih memunculkan peringatan.
  useInsertionEffect(() => {
    if (!active) return undefined;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [active]);
}
