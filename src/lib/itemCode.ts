/**
 * Kode barang otomatis: KKMM-NNNN.
 * KK = kode kategori, MM = kode 2 digit merek kendaraan (Universal = 01), NNNN = urutan berikutnya.
 * Logika ini mengikuti nextAutomaticItemCode di api/endpoints/items.php; server tetap menentukan kode akhir.
 */
export const twoDigitSegment = (value: string, fallback: string) => {
  const normalized = value.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const digits = normalized.replace(/\D/g, '');
  if (digits) return digits.slice(-2).padStart(2, '0');
  const words = normalized.split(/\s+/).filter(Boolean);
  const code = words.length > 1 ? `${words[0][0]}${words[1][0]}` : (words[0] || fallback).slice(0, 2);
  return code.padEnd(2, 'X');
};

export function previewItemCode(existingCodes: string[], category: { code?: string; name?: string } | undefined, vehicleBrandItemCode: string | undefined): string {
  const prefix = `${twoDigitSegment(category?.code || category?.name || '', '00')}${(vehicleBrandItemCode || '01').padStart(2, '0')}`;
  const pattern = new RegExp(`^${prefix}-(\\d{4})$`);
  const maxSequence = existingCodes.reduce((max, code) => {
    const match = code.toUpperCase().match(pattern);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `${prefix}-${String(maxSequence + 1).padStart(4, '0')}`;
}

/** Merek kendaraan untuk kode diletakkan pertama, karena server memakai urutan pertama untuk kode. */
export function withCodeBrandFirst(ids: string[], codeBrandId: string): string[] {
  return codeBrandId ? [codeBrandId, ...ids.filter(id => id !== codeBrandId)] : ids;
}
