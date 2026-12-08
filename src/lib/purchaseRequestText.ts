import type { PurchaseRequest, PurchaseRequestStatus } from '../types';

/** Harus identik dengan PURCHASE_REQUEST_TRANSITIONS di api/purchase-request.php (dijaga oleh tes). */
export const PURCHASE_REQUEST_TRANSITIONS: Record<PurchaseRequestStatus, PurchaseRequestStatus[]> = {
  draft: ['submitted', 'cancelled'],
  submitted: ['ordered', 'cancelled'],
  ordered: ['received', 'cancelled'],
  received: [],
  cancelled: [],
};

export const purchaseRequestStatusLabels: Record<PurchaseRequestStatus, string> = {
  draft: 'Draft',
  submitted: 'Diajukan',
  ordered: 'Dipesan',
  received: 'Diterima',
  cancelled: 'Dibatalkan',
};

/** Memesan ke supplier dan menandai diterima membutuhkan izin request:order. */
export function statusNeedsOrderPermission(status: PurchaseRequestStatus): boolean {
  return status === 'ordered' || status === 'received';
}

/** Langkah status yang boleh ditempuh dari `from`, menyembunyikan langkah yang butuh izin order bila tidak dimiliki. */
export function availableTransitions(from: PurchaseRequestStatus, canOrder: boolean): PurchaseRequestStatus[] {
  return PURCHASE_REQUEST_TRANSITIONS[from].filter(next => canOrder || !statusNeedsOrderPermission(next));
}

const singleLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, ' ').trim();

function shortDate(timestamp: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(timestamp);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : timestamp;
}

/** Teks siap tempel (WhatsApp/Salin) untuk satu permintaan barang. */
export function formatPurchaseRequestText(request: PurchaseRequest): string {
  const lines = [
    '*PERMINTAAN BARANG*',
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
  const notes = singleLine(request.notes);
  if (notes) lines.push(`Catatan: ${notes}`);
  lines.push(`Total: ${request.items.length} barang`);
  return lines.join('\n');
}
