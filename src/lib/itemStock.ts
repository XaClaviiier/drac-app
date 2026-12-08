import type { Item } from '../types';

export function itemMinimumStock(item: Pick<Item, 'minimumStock'>): number {
  const minimum = Number(item.minimumStock ?? 0);
  return Number.isInteger(minimum) && minimum >= 0 ? minimum : 0;
}

export function itemStockForBranch(item: Pick<Item, 'stock' | 'branchStocks'>, branchId: string): number {
  const stock = Number(branchId === 'ALL' ? item.stock : item.branchStocks?.[branchId]?.stock ?? 0);
  return Number.isFinite(stock) ? stock : 0;
}

/** Minimum 0 atau kosong berarti barang tidak dipantau. Stok sama dengan minimum sudah perlu dipesan. */
export function isItemBelowMinimum(item: Pick<Item, 'type' | 'minimumStock'>, stock: number): boolean {
  const minimum = itemMinimumStock(item);
  return item.type === 'Persediaan' && minimum > 0 && stock <= minimum;
}
