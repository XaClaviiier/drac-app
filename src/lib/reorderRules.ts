import type { Item } from '../types';

function wholeNonNegative(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = typeof value === 'number' ? value : Number.NaN;
  return Number.isInteger(number) && number >= 0 ? number : null;
}

/** Minimum dan target untuk satu cabang. Minimum 0 berarti barang tidak dipantau. */
export function effectiveMinimum(
  item: Pick<Item, 'minimumStock' | 'targetStock' | 'branchMinimums'>,
  branchId: string,
): { minimum: number; target: number | null } {
  const row = item.branchMinimums?.find(entry => entry.branchId === branchId);
  const minimum = wholeNonNegative(row ? row.minimumStock : item.minimumStock) ?? 0;
  const target = wholeNonNegative(row?.targetStock) ?? wholeNonNegative(item.targetStock);
  return { minimum, target: target !== null && target >= minimum ? target : null };
}

/** Stok sama dengan minimum sudah perlu dipesan. */
export function isReorderNeeded(minimum: number, quantity: number): boolean {
  return minimum > 0 && quantity <= minimum;
}

/** Dipakai untuk warna merah stok pada daftar barang: minimum cabang (atau global) sudah tercapai. */
export function isBelowBranchMinimum(item: Pick<Item, 'type' | 'minimumStock' | 'branchMinimums'>, branchId: string, stock: number): boolean {
  return item.type === 'Persediaan' && isReorderNeeded(effectiveMinimum(item, branchId).minimum, stock);
}

/** Jumlah saran pesan: isi sampai target (atau minimum), minimal 1, dikurangi yang sudah dipesan. */
export function suggestedOrderQty(minimum: number, target: number | null, quantity: number, onOrder: number): number {
  const wanted = Math.max(1, (target ?? minimum) - quantity);
  return Math.max(0, wanted - Math.max(0, onOrder));
}
