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
  /** Gudang pernah mencatat barang ini (baris warehouse_stocks ada). */
  hasStockRecord?: boolean;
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
  soldQty: number;
  receivedQty: number;
  /** Internal: minimal satu gudang sumber pernah mencatat barang ini. */
  hasStockRecord: boolean;
};

export type ReorderOptions = {
  warehouseId?: string;
  keyword: string;
  /** Kunci `${branchId}:${itemId}`. */
  avgPerWeek: Record<string, number>;
  /** Jumlah yang sudah dipesan (permintaan berstatus diajukan/dipesan), kunci `${branchId}:${itemId}`. */
  onOrder: Record<string, number>;
  /** Kosong berarti semua kategori. */
  categoryNames?: string[];
  onlyEmpty?: boolean;
  /** Terjual dalam periode, kunci `${branchId}:${itemId}`. */
  soldQty?: Record<string, number>;
  /** Masuk dalam periode, kunci `${branchId}:${itemId}`. */
  receivedQty?: Record<string, number>;
  activity?: 'all' | 'sold' | 'received' | 'any';
  /** Order Barang "Tampilkan semua barang": semua barang dengan minimum atau yang pernah tercatat, tidak hanya yang kurang. */
  includeAll?: boolean;
};

const UNCATEGORIZED = 'Tanpa Kategori';
const categoryOf = (line: Pick<ReorderLine, 'categoryName'>) => line.categoryName || UNCATEGORIZED;

/** Pilihan filter kategori dari baris yang tampil. */
export function reorderCategoryOptions(lines: ReorderLine[]): string[] {
  return [...new Set(lines.map(categoryOf))].sort((a, b) => a.localeCompare(b, 'id-ID'));
}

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
    if (current) { current.quantity += row.quantity; current.hasStockRecord ||= Boolean(row.hasStockRecord); continue; }
    const { minimum, target } = effectiveMinimum(item, row.branchId);
    grouped.set(key, {
      key, itemId: row.itemId, code: row.code, name: row.name, categoryName: row.categoryName,
      branchId: row.branchId, branchName: row.branchName,
      warehouseName: options.warehouseId ? row.warehouseName : 'Semua gudang',
      quantity: row.quantity, unit: row.unit, averageCost: row.averageCost,
      minStock: minimum, targetStock: target, onOrder: options.onOrder[key] ?? 0, suggestedQty: 0,
      avgPerWeek: options.avgPerWeek[key] ?? 0,
      soldQty: options.soldQty?.[key] ?? 0, receivedQty: options.receivedQty?.[key] ?? 0,
      hasStockRecord: Boolean(row.hasStockRecord),
    });
  }
  return [...grouped.values()].filter(line => {
    if (line.minStock > 0) {
      if (isReorderNeeded(line.minStock, line.quantity)) line.suggestedQty = suggestedOrderQty(line.minStock, line.targetStock, line.quantity, line.onOrder);
      else if (!options.includeAll) return false;
    } else if (options.includeAll ? !line.hasStockRecord : !options.onlyEmpty || !line.hasStockRecord) {
      // Barang tanpa minimum hanya tampil saat "Stok kosong" dipilih dan pernah tercatat di gudang; jumlah diisi sendiri.
      return false;
    }
    if (options.categoryNames?.length && !options.categoryNames.includes(categoryOf(line))) return false;
    if (options.onlyEmpty && line.quantity > 0) return false;
    const activity = options.activity ?? 'all';
    if (activity === 'sold' && line.soldQty <= 0) return false;
    if (activity === 'received' && line.receivedQty <= 0) return false;
    if (activity === 'any' && line.soldQty <= 0 && line.receivedQty <= 0) return false;
    return `${line.code} ${line.name} ${line.categoryName} ${line.branchName} ${line.warehouseName}`.toLocaleLowerCase('id-ID').includes(keyword);
  });
}
