type SelectableLine = { key: string; itemId: string; branchId: string; suggestedQty: number };

export type SelectionBranch =
  | { ok: true; branchId: string }
  | { ok: false; reason: 'empty' | 'multi-branch' };

export type RequestItemsResult =
  | { ok: true; items: Array<{ itemId: string; quantity: number; note: string }> }
  | { ok: false; key: string };

/** Bilangan bulat ≥ 1 dari teks isian; selain itu null. */
function parseQuantity(raw: string): number | null {
  const quantity = raw.trim() === '' ? NaN : Number(raw);
  return Number.isInteger(quantity) && quantity >= 1 ? quantity : null;
}

const lineText = (line: SelectableLine, edited: Record<string, string>) =>
  edited[line.key] ?? (line.suggestedQty > 0 ? String(line.suggestedQty) : '');

/** Satu permintaan hanya untuk satu cabang. */
export function selectionBranch(lines: Pick<SelectableLine, 'branchId'>[]): SelectionBranch {
  if (!lines.length) return { ok: false, reason: 'empty' };
  const branchId = lines[0].branchId;
  return lines.every(line => line.branchId === branchId) ? { ok: true, branchId } : { ok: false, reason: 'multi-branch' };
}

/** Jumlah bawaan = saran pesan; hasil editan (teks) menimpa. Wajib bilangan bulat ≥ 1. */
export function buildRequestItems(lines: SelectableLine[], edited: Record<string, string>): RequestItemsResult {
  const items: Array<{ itemId: string; quantity: number; note: string }> = [];
  for (const line of lines) {
    const quantity = parseQuantity(lineText(line, edited));
    if (quantity === null) return { ok: false, key: line.key };
    items.push({ itemId: line.itemId, quantity, note: '' });
  }
  return { ok: true, items };
}

/** Mengetik jumlah bulat ≥ 1 mencentang baris; kosong atau 0 melepasnya; isian lain tidak mengubah pilihan. */
export function selectionAfterEdit(selected: ReadonlySet<string>, key: string, raw: string): Set<string> {
  const next = new Set(selected);
  if (parseQuantity(raw) !== null) next.add(key);
  else if (raw.trim() === '' || Number(raw) === 0) next.delete(key);
  return next;
}

/** Ringkasan bar pesanan: jumlah baris dan total kuantitas yang valid. */
export function orderSummary(lines: SelectableLine[], edited: Record<string, string>): { count: number; totalQty: number } {
  return { count: lines.length, totalQty: lines.reduce((total, line) => total + (parseQuantity(lineText(line, edited)) ?? 0), 0) };
}

export function selectionHintText(selection: SelectionBranch): string {
  if (selection.ok) return '';
  return selection.reason === 'empty' ? 'Centang barang yang akan dipesan.' : 'Pilih barang dari satu cabang saja untuk satu Purchase Order.';
}
