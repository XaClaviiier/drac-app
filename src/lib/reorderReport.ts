import type { Item } from '../types';
import { effectiveMinimum, isReorderNeeded, suggestedOrderQty } from './reorderRules';

export type BalanceRow = {
  itemId: string;
  code: string;
  name: string;
  categoryName: string;
  branchId: string;
  branchName: string;
  warehouseId: string;
  warehouseName: string;
  quantity: number;
  unit: string;
  averageCost?: number;
};

export type ReorderLine = {
  key: string;
  itemId: string;
  code: string;
  name: string;
  categoryName: string;
  branchId: string;
  branchName: string;
  warehouseName: string;
  quantity: number;
  unit: string;
  averageCost?: number;
  minStock: number;
  targetStock: number | null;
  onOrder: number;
  suggestedQty: number;
  avgPerWeek: number;
};

type ReorderOptions = {
  warehouseId: string;
  keyword: string;
  /** Kunci `${branchId}:${itemId}`. */
  avgPerWeek: Record<string, number>;
  /** Jumlah yang sudah dipesan (permintaan berstatus diajukan/dipesan), kunci `${branchId}:${itemId}`. */
  onOrder: Record<string, number>;
};

/**
 * Daftar barang yang perlu dipesan. Stok dijumlahkan per barang per cabang (atau satu gudang bila dipilih)
 * lalu dibandingkan dengan minimum efektif cabang itu. Barang tanpa minimum tidak dipantau.
 */
export function buildReorderLines(
  rows: BalanceRow[],
  items: Map<string, Pick<Item, 'minimumStock' | 'targetStock' | 'branchMinimums'>>,
  options: ReorderOptions,
): ReorderLine[] {
  const keyword = options.keyword.trim().toLocaleLowerCase('id-ID');
  const grouped = new Map<string, ReorderLine>();
  for (const row of rows) {
    if (options.warehouseId && row.warehouseId !== options.warehouseId) continue;
    const item = items.get(row.itemId);
    if (!item) continue;
    const key = `${row.branchId}:${row.itemId}`;
    const current = grouped.get(key);
    if (current) { current.quantity += row.quantity; continue; }
    const { minimum, target } = effectiveMinimum(item, row.branchId);
    grouped.set(key, {
      key, itemId: row.itemId, code: row.code, name: row.name, categoryName: row.categoryName,
      branchId: row.branchId, branchName: row.branchName,
      warehouseName: options.warehouseId ? row.warehouseName : 'Semua gudang',
      quantity: row.quantity, unit: row.unit, averageCost: row.averageCost,
      minStock: minimum, targetStock: target, onOrder: options.onOrder[key] ?? 0, suggestedQty: 0,
      avgPerWeek: options.avgPerWeek[key] ?? 0,
    });
  }
  return [...grouped.values()].filter(line => {
    if (!isReorderNeeded(line.minStock, line.quantity)) return false;
    line.suggestedQty = suggestedOrderQty(line.minStock, line.targetStock, line.quantity, line.onOrder);
    return `${line.code} ${line.name} ${line.categoryName} ${line.branchName} ${line.warehouseName}`.toLocaleLowerCase('id-ID').includes(keyword);
  });
}
