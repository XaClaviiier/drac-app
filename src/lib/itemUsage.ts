import type { Item } from '../types';

export type UsageRow = {
  itemId: string;
  branchId: string;
  usedQty: number;
  movementCount: number;
  avgPerWeek: number;
  lastUsedAt: string | null;
};

export type UsageSummary = { usedQty: number; avgPerWeek: number; lastUsedAt: string | null };

/** Query rentang untuk inventory-reports/usage: 'all' = total keseluruhan, selain itu N hari terakhir termasuk hari ini. */
export function usageRangeQuery(period: 'all' | '30' | '90' | '365', today = new Date()): string {
  if (period === 'all') return 'all=1';
  const pad = (value: number) => String(value).padStart(2, '0');
  const format = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const from = new Date(today);
  from.setDate(from.getDate() - (Number(period) - 1));
  return `dateFrom=${format(from)}&dateTo=${format(today)}`;
}

/** Pemakaian per barang untuk satu cabang, atau dijumlahkan semua cabang bila `branchId` = 'ALL'. */
export function usageForBranch(rows: UsageRow[], branchId: string): Map<string, UsageSummary> {
  const result = new Map<string, UsageSummary>();
  for (const row of rows) {
    if (branchId !== 'ALL' && row.branchId !== branchId) continue;
    const current = result.get(row.itemId) ?? { usedQty: 0, avgPerWeek: 0, lastUsedAt: null };
    current.usedQty += row.usedQty;
    current.avgPerWeek = Math.round((current.avgPerWeek + row.avgPerWeek) * 10) / 10;
    if (row.lastUsedAt && (!current.lastUsedAt || row.lastUsedAt > current.lastUsedAt)) current.lastUsedAt = row.lastUsedAt;
    result.set(row.itemId, current);
  }
  return result;
}

/** Isian form per cabang (teks, supaya kosong bisa dibedakan dari 0). */
export type BranchMinimumInput = { branchId: string; minimum: string; target: string };

export function branchMinimumInputs(item: Pick<Item, 'branchMinimums'>, branches: Array<{ id: string }>): BranchMinimumInput[] {
  return branches.map(branch => {
    const row = item.branchMinimums?.find(entry => entry.branchId === branch.id);
    return {
      branchId: branch.id,
      minimum: row ? String(row.minimumStock) : '',
      target: row?.targetStock != null ? String(row.targetStock) : '',
    };
  });
}

const MAX_INTEGER = 2147483647;
const parseWhole = (text: string): number | null => (/^\d{1,10}$/.test(text.trim()) && Number(text) <= MAX_INTEGER ? Number(text) : null);

/** Pesan galat pertama, atau null bila isian valid. Minimum kosong berarti pakai minimum global. */
export function validateBranchMinimumInputs(inputs: BranchMinimumInput[]): string | null {
  for (const input of inputs) {
    const minimum = input.minimum.trim();
    const target = input.target.trim();
    if (minimum === '') {
      if (target !== '') return 'Isi stok minimum cabang sebelum mengisi target stok.';
      continue;
    }
    const minimumNumber = parseWhole(minimum);
    if (minimumNumber === null) return 'Stok minimum cabang harus bilangan bulat antara 0 dan 2.147.483.647.';
    if (target !== '') {
      const targetNumber = parseWhole(target);
      if (targetNumber === null) return 'Target stok cabang harus bilangan bulat antara 0 dan 2.147.483.647.';
      if (targetNumber < minimumNumber) return 'Target stok tidak boleh lebih kecil dari stok minimum.';
    }
  }
  return null;
}

/** Hanya baris dengan minimum terisi yang dikirim; 0 eksplisit berarti tidak dipantau di cabang itu. */
export function branchMinimumsPayload(inputs: BranchMinimumInput[]): Array<{ branchId: string; minimumStock: number; targetStock: number | null }> {
  return inputs
    .filter(input => input.minimum.trim() !== '')
    .map(input => ({
      branchId: input.branchId,
      minimumStock: Number(input.minimum),
      targetStock: input.target.trim() === '' ? null : Number(input.target),
    }));
}
