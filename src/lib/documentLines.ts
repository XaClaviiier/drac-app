/**
 * Aturan baris dokumen (WO dan faktur) yang sebelumnya disalin per halaman.
 * Catatan: nama cetak per baris (serviceReceiptName vs invoiceItemReceiptName)
 * sengaja belum disatukan; prioritas description vs receiptDescription masih
 * menunggu keputusan produk.
 */

export interface DocumentLineLike {
  name: string;
  description?: string;
}

/** Baris isi paket: nama berawalan "   -" atau keterangan "Isi dari paket: ...". */
export const isPackageMemberLine = (line: DocumentLineLike): boolean =>
  line.name.startsWith('   -') || /^Isi dari paket:/i.test(line.description || '');

/** Baris anggota paket yang berurutan tepat setelah baris indeks tertentu. */
export const packageMembersAfter = <T extends DocumentLineLike>(lines: T[], index: number): T[] => {
  const members: T[] = [];
  for (let cursor = index + 1; cursor < lines.length && isPackageMemberLine(lines[cursor]); cursor += 1) {
    members.push(lines[cursor]);
  }
  return members;
};

export const cleanPackageLabel = (value: string): string => value.replace(/^(?:\s*\[PAKET\]\s*)+/i, '').trim();

export const lineTotal = (lines: Array<{ price: number; qty: number }>): number =>
  lines.reduce((sum, line) => sum + line.price * line.qty, 0);

/** Persen diskon terhadap subtotal, dibulatkan; 0 bila subtotal kosong. */
export const discountPercent = (subtotal: number, discount: number): number =>
  subtotal > 0 ? Math.round((discount / subtotal) * 100) : 0;
