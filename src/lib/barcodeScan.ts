import type { Item } from '../types';

/** Samakan hasil scan dengan data tersimpan: buang spasi/kontrol, abaikan huruf besar-kecil. */
export function normalizeScan(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f\s]+/g, '').toLowerCase();
}

/** Cari barang dari hasil scan: barcode dulu, lalu kode barang, lalu nomor OEM. Jasa dan Paket dilewati. */
export function findItemsByScan(items: Item[], scanned: string): Item[] {
  const needle = normalizeScan(scanned);
  if (!needle) return [];
  const stocked = items.filter(item => item.type !== 'Jasa' && item.type !== 'Group');
  const by = (pick: (item: Item) => string | undefined) => stocked.filter(item => normalizeScan(pick(item) || '') === needle);
  return by(item => item.barcode).length ? by(item => item.barcode)
    : by(item => item.code).length ? by(item => item.code)
    : by(item => item.oemPartNumber);
}
