import type { ItemSubstitute } from '../types';

/** Barang itu sendiri, barang yang sama, atau nomor yang sama tidak ditambahkan dua kali. */
export function addSubstitute(rows: ItemSubstitute[], row: ItemSubstitute, itemId?: string): ItemSubstitute[] {
  const partNumber = row.partNumber.trim().toUpperCase();
  if (!partNumber || (row.substituteItemId && row.substituteItemId === itemId)) return rows;
  const duplicate = rows.some(current => current.partNumber.toUpperCase() === partNumber
    || (row.substituteItemId && current.substituteItemId === row.substituteItemId));
  return duplicate ? rows : [...rows, row];
}

export function substituteError(rows: ItemSubstitute[]): string {
  const missing = rows.find(row => row.fitType === 'Modify' && !row.notes?.trim());
  return missing ? `Isi catatan perubahan untuk part pengganti ${missing.partNumber}.` : '';
}
