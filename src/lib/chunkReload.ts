type ReloadStorage = Pick<Storage, 'getItem' | 'setItem'>;

const RELOAD_KEY = 'drac-chunk-reload-at';
const RELOAD_WINDOW_MS = 30_000;

/**
 * Setelah deploy, tab lama bisa meminta file chunk yang sudah dihapus.
 * Muat ulang halaman sekali supaya index.html terbaru terambil; tahan reload
 * berikutnya dalam 30 detik agar chunk yang memang rusak tidak membuat loop.
 */
export function shouldReloadAfterChunkError(storage: ReloadStorage, now: number = Date.now()): boolean {
  try {
    const last = Number(storage.getItem(RELOAD_KEY) || 0);
    if (Number.isFinite(last) && now - last < RELOAD_WINDOW_MS) return false;
    storage.setItem(RELOAD_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}
