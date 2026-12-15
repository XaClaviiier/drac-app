/** Lampu peringatan ("check engine"): merah = data salah/uang tertahan, kuning = perlu diurus. */
export type WarningLevel = 'red' | 'yellow';

export type WarningRow = {
  key: string;
  label: string;
  level: WarningLevel;
  count: number;
  /** Teks pengganti angka, mis. jumlah rupiah. */
  value?: string;
  to: string;
};

export type WarningInput = {
  workOrders: Array<{ kind: 'register' | 'process' | 'invoice' | 'payment'; severity: 'warning' | 'critical' }>;
  negativeStock: number;
  belowMinimum: number;
  agedInvoices: number;
  unsubmittedCash: number;
  can: { workOrders: boolean; negativeStock: boolean; belowMinimum: boolean; invoices: boolean; cash: boolean };
};

export const AGED_INVOICE_DAYS = 7;

export function isAgedUnpaid(invoice: { date: string; total: number; payment: number }, today: string): boolean {
  const age = (Date.parse(today) - Date.parse(invoice.date.slice(0, 10))) / 86_400_000;
  return Number(invoice.total) > Number(invoice.payment) && age > AGED_INVOICE_DAYS;
}

export function buildWarningRows(input: WarningInput): WarningRow[] {
  const { can } = input;
  const ofKind = (kind: WarningInput['workOrders'][number]['kind']) => input.workOrders.filter(row => row.kind === kind);
  const late = ofKind('invoice');
  const rows: Array<WarningRow | false> = [
    can.negativeStock && { key: 'negative-stock', label: 'Stok Minus', level: 'red', count: input.negativeStock, to: '/reports/inventory?availability=NEGATIVE' },
    can.workOrders && { key: 'invoice', label: 'Selesai Belum Faktur', level: late.some(row => row.severity === 'critical') ? 'red' : 'yellow', count: late.length, to: '/workorders?attentionKind=invoice' },
    can.workOrders && { key: 'register', label: 'Register Mengambang', level: 'red', count: ofKind('register').length, to: '/workorders?attentionKind=register' },
    can.belowMinimum && { key: 'below-minimum', label: 'Stok di Bawah Minimum', level: 'yellow', count: input.belowMinimum, to: '/reports/stock-reorder' },
    can.workOrders && { key: 'process', label: 'Dikerjakan Terlambat', level: 'yellow', count: ofKind('process').length, to: '/workorders?attentionKind=process' },
    can.invoices && { key: 'aged', label: `Belum Lunas > ${AGED_INVOICE_DAYS} Hari`, level: 'yellow', count: input.agedInvoices, to: '/invoices' },
    can.cash && { key: 'cash', label: 'Tunai Belum Disetor', level: 'yellow', count: input.unsubmittedCash > 0 ? 1 : 0, value: `Rp ${input.unsubmittedCash.toLocaleString('id-ID')}`, to: '/branch-deposits' },
  ];
  const shown = rows.filter((row): row is WarningRow => Boolean(row) && (row as WarningRow).count > 0);
  return [...shown.filter(row => row.level === 'red'), ...shown.filter(row => row.level === 'yellow')];
}

export function summarizeWarnings(rows: WarningRow[]): { total: number; level: WarningLevel | null } {
  return {
    total: rows.reduce((sum, row) => sum + row.count, 0),
    level: rows.some(row => row.level === 'red') ? 'red' : rows.length ? 'yellow' : null,
  };
}
