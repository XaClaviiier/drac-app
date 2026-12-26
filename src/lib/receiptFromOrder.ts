import type { GoodsReceiptItem, Item } from '../types';

export type ReceiptLineFromOrder = { itemId: string; qty: number; requestItemId: string };
export type ReceiptFromOrder = { id: string; requestNumber: string; lines: ReceiptLineFromOrder[] };

/** Baris penerimaan dari sisa Order Barang: hanya yang masih tersisa dan barangnya masih ada di master. */
export function receiptLinesFromOrder(
  order: { items: Array<{ id: string; itemId: string; remainingQuantity?: number }> },
  items: Array<Pick<Item, 'id'>>,
): ReceiptLineFromOrder[] {
  const known = new Set(items.map(item => item.id));
  return order.items
    .filter(line => (line.remainingQuantity ?? 0) > 0 && known.has(line.itemId))
    .map(line => ({ itemId: line.itemId, qty: line.remainingQuantity as number, requestItemId: line.id }));
}

/**
 * Baris formulir Terima Barang (kode, nama, satuan dari master).
 * Harga sementara = harga beli master, sama seperti baris yang ditambah manual;
 * faktur pembelian nanti menggantinya dengan harga faktur.
 */
export function receiptItemsFromOrder(order: ReceiptFromOrder, items: Array<Pick<Item, 'id' | 'code' | 'name' | 'unit' | 'purchasePrice'>>): GoodsReceiptItem[] {
  const byId = new Map(items.map(item => [item.id, item]));
  return order.lines.flatMap(line => {
    const item = byId.get(line.itemId);
    if (!item) return [];
    const unitPrice = item.purchasePrice || 0;
    return [{ id: `${order.id}-${line.itemId}`, itemId: item.id, itemCode: item.code, itemName: item.name, qty: line.qty, unit: item.unit,
      qtyInvoiced: 0, unitPrice: item.purchasePrice || 0, discountPercent: 0, discountAmount: 0, subtotal: line.qty * unitPrice,
      requestItemId: line.requestItemId }];
  });
}

/** Sisa tiap baris Order Barang saat formulir dibuka: requestItemId → qty yang belum diterima. */
export function orderRemainingByLine(order: ReceiptFromOrder): Record<string, number> {
  return Object.fromEntries(order.lines.map(line => [line.requestItemId, line.qty]));
}

/** Sisa order untuk satu baris penerimaan; null bila bukan dari order atau barisnya di luar order. */
export function orderRemainingForLine(remaining: Record<string, number> | undefined, line: Pick<GoodsReceiptItem, 'requestItemId'>): number | null {
  if (!remaining || !line.requestItemId) return null;
  return line.requestItemId in remaining ? remaining[line.requestItemId] : null;
}

export function exceedsOrderRemaining(qty: number, remaining: number | null): boolean {
  return remaining !== null && qty > remaining;
}
