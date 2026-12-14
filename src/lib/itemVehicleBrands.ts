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

/**
 * Gabungan merek dari Kendaraan yang Cocok dan pilihan tangan.
 * Barang baru: pilihan tangan di depan karena merek pertama menentukan kode.
 * Barang lama: kode sudah tetap, jadi urutan dari kendaraan dipertahankan.
 */
export function combineVehicleBrandIds(picked: string[], fromFitment: string[], isNew: boolean): string[] {
  return [...new Set(isNew ? [...picked, ...fromFitment] : [...fromFitment, ...picked])];
}
