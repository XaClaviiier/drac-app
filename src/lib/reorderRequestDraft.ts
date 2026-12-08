type SelectableLine = { key: string; itemId: string; branchId: string; suggestedQty: number };

export type SelectionBranch =
  | { ok: true; branchId: string }
  | { ok: false; reason: 'empty' | 'multi-branch' };

export type RequestItemsResult =
  | { ok: true; items: Array<{ itemId: string; quantity: number; note: string }> }
  | { ok: false; key: string };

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
    const raw = edited[line.key] ?? (line.suggestedQty > 0 ? String(line.suggestedQty) : '');
    const quantity = raw.trim() === '' ? NaN : Number(raw);
    if (!Number.isInteger(quantity) || quantity < 1) return { ok: false, key: line.key };
    items.push({ itemId: line.itemId, quantity, note: '' });
  }
  return { ok: true, items };
}
