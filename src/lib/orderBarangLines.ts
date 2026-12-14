/** Baris barang di form Order Barang (baru maupun draf). Jumlah disimpan sebagai teks isian. */
export type OrderLine = {
  id: string;
  itemId: string;
  code: string;
  name: string;
  unit: string;
  quantity: string;
  note: string;
  receivedQuantity?: number;
  remainingQuantity?: number;
};

type OrderableItem = { id: string; code: string; name: string; unit: string };
type ShortageLine = { key: string; itemId: string; code: string; name: string; unit: string; suggestedQty: number };

/** Sama dengan PURCHASE_REQUEST_MAX_QUANTITY di api/purchase-request.php. */
export const ORDER_LINE_MAX_QUANTITY = 1000000;

function parseQuantity(raw: string): number | null {
  const text = raw.trim();
  const quantity = text === '' ? NaN : Number(text);
  return Number.isInteger(quantity) && quantity >= 1 && quantity <= ORDER_LINE_MAX_QUANTITY ? quantity : null;
}

/** Tambah barang dengan jumlah 1. Barang yang sudah ada tidak digandakan; baris lamanya yang ditunjuk. */
export function addOrderItem(lines: OrderLine[], item: OrderableItem, newId: string): { lines: OrderLine[]; lineId: string; added: boolean } {
  const existing = lines.find(line => line.itemId === item.id);
  if (existing) return { lines, lineId: existing.id, added: false };
  const line: OrderLine = { id: newId, itemId: item.id, code: item.code, name: item.name, unit: item.unit, quantity: '1', note: '' };
  return { lines: [...lines, line], lineId: newId, added: true };
}

/** Barang dari Stok Kurang: jumlah yang diketik, atau saran pesan bila tidak diubah. */
export function orderLinesFromShortage(short: ShortageLine[], edited: Record<string, string>): { ok: true; lines: OrderLine[] } | { ok: false; key: string } {
  const lines: OrderLine[] = [];
  for (const [index, row] of short.entries()) {
    const text = edited[row.key] ?? (row.suggestedQty > 0 ? String(row.suggestedQty) : '');
    const quantity = parseQuantity(text);
    if (quantity === null) return { ok: false, key: row.key };
    lines.push({ id: `SK-${index + 1}-${row.itemId}`, itemId: row.itemId, code: row.code, name: row.name, unit: row.unit, quantity: String(quantity), note: '' });
  }
  return { ok: true, lines };
}

/** Barang yang dipilih di Barang & Jasa: jumlah awal mengisi sampai target cabang, atau 1 bila tanpa target atau stok sudah cukup. */
export function orderLinesFromItems(items: Array<OrderableItem & { stock: number; target: number | null }>): OrderLine[] {
  return items.map((item, index) => ({
    id: `BJ-${index + 1}-${item.id}`, itemId: item.id, code: item.code, name: item.name, unit: item.unit,
    quantity: String(Math.min(ORDER_LINE_MAX_QUANTITY, Math.max(1, item.target === null ? 1 : item.target - item.stock))), note: '',
  }));
}

/** Isi permintaan ke API. Gagal menunjuk baris pertama yang jumlahnya tidak valid. */
export function orderRequestItems(lines: OrderLine[]):
  | { ok: true; items: Array<{ itemId: string; quantity: number; note: string }> }
  | { ok: false; lineId: string; message: string } {
  if (!lines.length) return { ok: false, lineId: '', message: 'Tambahkan minimal satu barang.' };
  const items: Array<{ itemId: string; quantity: number; note: string }> = [];
  for (const line of lines) {
    const quantity = parseQuantity(line.quantity);
    if (quantity === null) return { ok: false, lineId: line.id, message: `Jumlah ${line.name} harus bilangan bulat 1 sampai ${ORDER_LINE_MAX_QUANTITY.toLocaleString('id-ID')}.` };
    items.push({ itemId: line.itemId, quantity, note: line.note.trim() });
  }
  return { ok: true, items };
}

export function orderLinesTotal(lines: OrderLine[]): { count: number; totalQty: number } {
  return { count: lines.length, totalQty: lines.reduce((total, line) => total + (parseQuantity(line.quantity) ?? 0), 0) };
}
