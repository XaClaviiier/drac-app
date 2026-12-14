import type { Item } from '../types';

/** Filter daftar barang berdasarkan mobil. Daftar kosong berarti tidak disaring. */
export type ItemVehicleFilter = { brandIds: string[]; models: string[]; ccs: string[] };

const fitments = (item: Item) => (item.vehicleCompatibilities || []).filter(row => row.fitmentStatus !== 'Rejected');

export const ccLabel = (cc: number) => `${cc.toLocaleString('id-ID')} CC`;

/**
 * Merek saja: cocok dengan merek kendaraan barang, termasuk yang dipilih tangan.
 * Tipe dan CC: harus terpenuhi oleh satu baris Kendaraan yang Cocok yang sama.
 * Baris tanpa CC berarti semua CC, hanya dianggap cocok bila merek atau tipe juga dipilih,
 * supaya filter CC saja tidak menampilkan hampir semua barang.
 */
export function matchesItemVehicle(item: Item, { brandIds, models, ccs }: ItemVehicleFilter): boolean {
  if (!brandIds.length && !models.length && !ccs.length) return true;
  const rows = fitments(item);
  if (!models.length && !ccs.length) {
    const own = item.vehicleBrandIds?.length ? item.vehicleBrandIds : [item.vehicleBrandId];
    return brandIds.some(id => own.includes(id) || rows.some(row => row.brandId === id));
  }
  return rows.some(row =>
    (!brandIds.length || brandIds.includes(row.brandId))
    && (!models.length || models.includes(row.modelName || ''))
    && (!ccs.length || (row.engineCc ? ccs.includes(ccLabel(row.engineCc)) : brandIds.length > 0 || models.length > 0)));
}

/** Pilihan filter hanya dari data yang benar-benar dipakai barang; tipe dan CC menyempit mengikuti pilihan di atasnya. */
export function itemVehicleFilterOptions(items: Item[], { brandIds, models }: Pick<ItemVehicleFilter, 'brandIds' | 'models'>) {
  const rows = items.flatMap(fitments);
  const brands = new Set(rows.map(row => row.brandId));
  items.forEach(item => (item.vehicleBrandIds || []).forEach(id => brands.add(id)));
  const inBrand = rows.filter(row => !brandIds.length || brandIds.includes(row.brandId));
  const inModel = inBrand.filter(row => !models.length || models.includes(row.modelName || ''));
  return {
    brandIds: [...brands].filter(Boolean),
    models: [...new Set(inBrand.map(row => row.modelName || '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id')),
    ccs: [...new Set(inModel.map(row => row.engineCc || 0).filter(Boolean))].sort((a, b) => a - b).map(ccLabel),
  };
}
