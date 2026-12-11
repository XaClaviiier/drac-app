// Logika menu split button pada rail aksi Accurate, dipisah agar bisa diuji tanpa DOM.

export type RailMenuOption = { label: string; onSelect: () => void; disabled?: boolean };

/** Panah rail aktif hanya bila ada minimal satu pilihan yang bisa dipilih. */
export function hasEnabledOption(options?: RailMenuOption[]): boolean {
  return Boolean(options?.some(option => !option.disabled));
}

/**
 * Indeks item berikutnya untuk tombol keyboard di menu. ArrowDown/ArrowUp berputar
 * dan melewati item nonaktif; Home/End ke item aktif pertama/terakhir.
 * Tombol lain, atau semua item nonaktif, menghasilkan null.
 */
export function menuKeyTarget(current: number, key: string, disabled: boolean[]): number | null {
  const enabled = disabled.flatMap((isDisabled, index) => (isDisabled ? [] : [index]));
  if (!enabled.length) return null;
  if (key === 'Home') return enabled[0];
  if (key === 'End') return enabled[enabled.length - 1];
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return null;
  const step = key === 'ArrowDown' ? 1 : -1;
  for (let offset = 1; offset <= disabled.length; offset++) {
    const index = (current + step * offset + disabled.length * offset) % disabled.length;
    if (!disabled[index]) return index;
  }
  return null;
}
