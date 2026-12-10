import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useBeforeUnloadWarning } from './useBeforeUnloadWarning';
import type { EditorGuardRegistry } from '../lib/editorGuardRegistry';

const EditorGuardContext = createContext<EditorGuardRegistry | null>(null);

export function EditorGuardProvider({ registry, children }: { registry: EditorGuardRegistry; children: ReactNode }) {
  return <EditorGuardContext.Provider value={registry}>{children}</EditorGuardContext.Provider>;
}

type UnsavedEditorGuardOptions = {
  /** Editor sedang terbuka; navigasi modul harus menanyakan editor dulu. */
  active: boolean;
  /** Ada perubahan yang belum disimpan; browser memperingatkan saat tab ditutup. */
  dirty: boolean;
  /** Tanya pengguna lalu tutup editor; kembalikan false bila pengguna batal. */
  requestClose: () => Promise<boolean>;
  /** Editor tetap hidup saat pindah modul; hanya ditanya saat tab modulnya ditutup. */
  keepsDraftOnNavigate?: boolean;
};

/**
 * Guard bersama untuk editor dokumen (WO, Faktur): navigasi lewat menu/tab
 * Layout memanggil requestClose, dan menutup/memuat ulang tab browser saat
 * ada perubahan memunculkan peringatan bawaan browser.
 */
export function useUnsavedEditorGuard({ active, dirty, requestClose, keepsDraftOnNavigate = false }: UnsavedEditorGuardOptions) {
  const registry = useContext(EditorGuardContext);
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;

  useEffect(() => {
    if (!active || !registry) return undefined;
    return registry.register(() => requestCloseRef.current(), { keepsDraftOnNavigate });
  }, [active, registry, keepsDraftOnNavigate]);

  useBeforeUnloadWarning(dirty);
}
