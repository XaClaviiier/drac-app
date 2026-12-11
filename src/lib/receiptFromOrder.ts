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

/** Baris formulir Terima Barang (kode, nama, satuan dari master; harga 0 seperti penerimaan internal). */
export function receiptItemsFromOrder(order: ReceiptFromOrder, items: Array<Pick<Item, 'id' | 'code' | 'name' | 'unit'>>): GoodsReceiptItem[] {
  const byId = new Map(items.map(item => [item.id, item]));
  return order.lines.flatMap(line => {
    const item = byId.get(line.itemId);
    if (!item) return [];
    return [{ id: `${order.id}-${line.itemId}`, itemId: item.id, itemCode: item.code, itemName: item.name, qty: line.qty, unit: item.unit,
      qtyInvoiced: 0, unitPrice: 0, requestItemId: line.requestItemId }];
  });
}
