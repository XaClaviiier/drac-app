import type { PurchaseRequest, PurchaseRequestStatus } from '../types';

/** Harus identik dengan PURCHASE_REQUEST_TRANSITIONS di api/purchase-request.php (dijaga oleh tes). */
export const PURCHASE_REQUEST_TRANSITIONS: Record<PurchaseRequestStatus, PurchaseRequestStatus[]> = {
  draft: ['submitted', 'cancelled'],
  submitted: ['cancelled'],
  ordered: ['cancelled'],
  partial: ['closed'],
  received: [],
  closed: [],
  cancelled: [],
};

export const purchaseRequestStatusLabels: Record<PurchaseRequestStatus, string> = {
  draft: 'Draf',
  submitted: 'Diajukan',
  ordered: 'Diajukan',
  partial: 'Diterima Sebagian',
  received: 'Diterima',
  closed: 'Ditutup',
  cancelled: 'Dibatalkan',
};

/** Langkah status manual dari `from`. Diterima Sebagian/Diterima hanya lewat Penerimaan Barang; Diterima Sebagian boleh ditutup. */
export function availableTransitions(from: PurchaseRequestStatus): PurchaseRequestStatus[] {
  return PURCHASE_REQUEST_TRANSITIONS[from] ?? [];
}

const singleLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, ' ').trim();

function shortDate(timestamp: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(timestamp);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : timestamp;
}

/** Teks siap tempel (WhatsApp/Salin) untuk satu Order Barang. */
export function formatPurchaseRequestText(request: PurchaseRequest): string {
  const lines = [
    '*ORDER BARANG*',
    `No: ${request.requestNumber}`,
    `Cabang: ${singleLine(request.branchName)}`,
    `Tanggal: ${shortDate(request.requestedAt)}`,
  ];
  if (request.supplierName) lines.push(`Supplier: ${singleLine(request.supplierName)}`);
  lines.push(`Status: ${purchaseRequestStatusLabels[request.status]}`, '');
  request.items.forEach((item, index) => {
    const note = singleLine(item.note);
    lines.push(`${index + 1}. ${item.code} · ${singleLine(item.name)} — ${item.quantity} ${item.unit}${note ? ` (${note})` : ''}`);
  });
  lines.push('');
  if (request.status === 'closed') {
    for (const item of request.items) {
      const short = item.remainingQuantity ?? Math.max(0, item.quantity - item.receivedQuantity);
      if (short > 0) lines.push(`Barang kurang: ${item.code} · ${singleLine(item.name)} ${short} ${item.unit}`);
    }
    const closeNote = singleLine(request.closeNote ?? '');
    if (closeNote) lines.push(`Keterangan tutup: ${closeNote}`);
  }
  const notes = singleLine(request.notes);
  if (notes) lines.push(`Catatan: ${notes}`);
  lines.push(`Total: ${request.items.length} barang`);
  return lines.join('\n');
}
