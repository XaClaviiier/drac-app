import type { ItemVehicleCompatibility } from '../types';

/**
 * Merek kendaraan barang diambil dari daftar Kendaraan yang Cocok; yang pertama menentukan kode barang otomatis.
 * Tanpa kecocokan, merek yang sudah tersimpan dipertahankan.
 */
export function itemVehicleBrandIds(rows: ItemVehicleCompatibility[], brands: Array<{ id: string; isActive: boolean }>, fallback: string[]): string[] {
  const active = new Set(brands.filter(brand => brand.isActive).map(brand => brand.id));
  const ids = [...new Set(rows.filter(row => row.fitmentStatus !== 'Rejected' && active.has(row.brandId)).map(row => row.brandId))];
  return ids.length ? ids : fallback;
}
