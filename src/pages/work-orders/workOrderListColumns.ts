import { useEffect, useState } from 'react';
import { useConfigurableTable, type TableSort } from '../../components/ConfigurableTable';
import type { WorkOrder } from '../../types';
import type { WorkOrderAttentionKind } from '../../lib/workOrderAttention';

export type WorkOrderColumnKey = 'number' | 'date' | 'customer' | 'services' | 'total' | 'attention' | 'createdBy' | 'actions';
export const WORK_ORDER_COLUMNS: Array<{ key: WorkOrderColumnKey; label: string; locked?: boolean }> = [
  { key: 'number', label: 'No. WO / Status / Cabang', locked: true },
  { key: 'date', label: 'Tanggal', locked: true },
  { key: 'attention', label: 'Perhatian', locked: true },
  { key: 'customer', label: 'Pelanggan / Kendaraan' },
  { key: 'services', label: 'Layanan' },
  { key: 'total', label: 'Total' },
  { key: 'createdBy', label: 'Dibuat Oleh' },
  { key: 'actions', label: 'Aksi', locked: true },
];
export const DEFAULT_WORK_ORDER_COLUMNS = WORK_ORDER_COLUMNS.map(column => column.key);
export const COMPACT_WORK_ORDER_COLUMNS: WorkOrderColumnKey[] = ['number', 'date', 'customer', 'attention', 'actions'];
export const WORK_ORDER_SORTABLE_COLUMNS: WorkOrderColumnKey[] = ['number', 'date', 'customer', 'total', 'createdBy', 'attention'];
export const WORK_ORDER_COLUMN_WIDTHS: Record<WorkOrderColumnKey, number> = {
  number: 190,
  date: 155,
  customer: 330,
  services: 260,
  total: 150,
  attention: 180,
  createdBy: 165,
  actions: 150,
};

/** Kolom wajib (No. WO, Tanggal, Perhatian, Aksi) selalu ikut; kunci yang tidak dikenal dibuang. */
export function normalizeVisibleColumns(columns: readonly string[]): WorkOrderColumnKey[] {
  const valid = columns.filter((key): key is WorkOrderColumnKey => WORK_ORDER_COLUMNS.some(column => column.key === key));
  return Array.from(new Set<WorkOrderColumnKey>(['number', 'date', ...valid, 'attention', 'actions']));
}

/** Urutan tabel desktop; tanpa sortir aktif, larik asal (urut terbaru) dikembalikan apa adanya. */
export function sortWorkOrderRows<T extends WorkOrder>(
  rows: T[],
  sort: TableSort<WorkOrderColumnKey>,
  attentionByWorkOrderId: ReadonlyMap<string, { kind: WorkOrderAttentionKind }>,
  statusLabel: (status: WorkOrder['status']) => string,
): T[] {
  if (!sort) return rows;
  const { key, direction } = sort;
  const factor = direction === 'asc' ? 1 : -1;
  const attentionRank = (workOrder: WorkOrder) => {
    const kind = attentionByWorkOrderId.get(workOrder.id)?.kind;
    if (kind === 'register' || kind === 'process') return 2;
    if (kind === 'invoice' || kind === 'payment') return 1;
    return 0;
  };
  return [...rows].sort((left, right) => {
    let comparison = 0;
    if (key === 'number') comparison = `${left.woNumber}|${statusLabel(left.status)}`.localeCompare(`${right.woNumber}|${statusLabel(right.status)}`, 'id', { numeric: true });
    if (key === 'date') comparison = `${left.date} ${left.transactionTime || ''}`.localeCompare(`${right.date} ${right.transactionTime || ''}`);
    if (key === 'customer') comparison = `${left.customerName}|${left.plateNumber}|${left.vehicleInfo}`.localeCompare(`${right.customerName}|${right.plateNumber}|${right.vehicleInfo}`, 'id', { numeric: true });
    if (key === 'total') comparison = left.total - right.total;
    if (key === 'createdBy') comparison = (left.createdByName || '').localeCompare(right.createdByName || '', 'id');
    if (key === 'attention') comparison = attentionRank(left) - attentionRank(right);
    return comparison * factor || right.date.localeCompare(left.date) || right.woNumber.localeCompare(left.woNumber);
  });
}

/**
 * Kolom daftar WO per pengguna: pilihan kolom tampil (localStorage) plus urutan,
 * lebar, dan sortir dari useConfigurableTable.
 */
export function useWorkOrderListColumns(userKey: string) {
  const columnStorageKey = `dokterac_wo_columns_${userKey}`;
  const table = useConfigurableTable<WorkOrderColumnKey>({
    storageKey: `${columnStorageKey}_layout_v1`,
    defaultOrder: DEFAULT_WORK_ORDER_COLUMNS,
    defaultWidths: WORK_ORDER_COLUMN_WIDTHS,
    sortableKeys: WORK_ORDER_SORTABLE_COLUMNS,
    fixedRightKeys: ['actions'],
  });
  const [visibleColumns, setVisibleColumns] = useState<WorkOrderColumnKey[]>(DEFAULT_WORK_ORDER_COLUMNS);
  const [showColumnPicker, setShowColumnPicker] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(columnStorageKey);
      setVisibleColumns(saved ? normalizeVisibleColumns(JSON.parse(saved) as string[]) : DEFAULT_WORK_ORDER_COLUMNS);
    } catch {
      setVisibleColumns(DEFAULT_WORK_ORDER_COLUMNS);
    }
  }, [columnStorageKey]);

  const isColumnVisible = (key: WorkOrderColumnKey) => visibleColumns.includes(key);
  const updateVisibleColumns = (columns: WorkOrderColumnKey[]) => {
    const next = normalizeVisibleColumns(columns);
    setVisibleColumns(next);
    try {
      localStorage.setItem(columnStorageKey, JSON.stringify(next));
    } catch {
      // Penyimpanan diblokir: pilihan tetap berlaku sampai halaman dimuat ulang.
    }
  };
  const toggleColumn = (key: WorkOrderColumnKey) => {
    if (WORK_ORDER_COLUMNS.find(column => column.key === key)?.locked) return;
    updateVisibleColumns(isColumnVisible(key)
      ? visibleColumns.filter(column => column !== key)
      : [...visibleColumns, key]);
  };
  const orderedVisibleColumns = (table.isDesktop ? table.order : DEFAULT_WORK_ORDER_COLUMNS).filter(isColumnVisible);

  return { table, isColumnVisible, updateVisibleColumns, toggleColumn, orderedVisibleColumns, showColumnPicker, setShowColumnPicker };
}
