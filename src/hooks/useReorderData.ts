import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/apiClient';
import { localDateKey } from '../lib/date';
import type { UsageRow } from '../lib/itemUsage';
import type { BalanceRow } from '../lib/reorderReport';

type InventoryBalancesReport = {
  canViewCosts: boolean;
  warehouses: Array<{ id: string; name: string; branchId: string; branchName: string }>;
  rows: Array<BalanceRow & { inventoryValue?: number }>;
};
type SalesUsageRow = UsageRow & { soldQty?: number };
type ReceivedRow = { itemId: string; branchId: string; receivedQty: number; lastReceivedAt: string | null };

export type ReorderData = {
  rows: BalanceRow[];
  avgPerWeek: Record<string, number>;
  soldQty: Record<string, number>;
  receivedQty: Record<string, number>;
  onOrder: Record<string, number>;
  loading: boolean;
  error: string;
};

const byKey = <T extends { branchId: string; itemId: string }>(rows: T[], value: (row: T) => number) =>
  Object.fromEntries(rows.map(row => [`${row.branchId}:${row.itemId}`, value(row)]));

/** Saldo stok, pemakaian, barang masuk, dan jumlah yang masih dipesan untuk Stok Kurang dan Order Barang. */
export function useReorderData(branchId: string, days: number, refreshKey: number): ReorderData {
  const { dataUpdatedAt, hasPermission } = useApp();
  const canSeeRequests = hasPermission('request:view');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState<{ branchId: string; report: InventoryBalancesReport } | null>(null);
  const [usageRows, setUsageRows] = useState<SalesUsageRow[]>([]);
  const [receivedRows, setReceivedRows] = useState<ReceivedRow[]>([]);
  const [onOrder, setOnOrder] = useState<Record<string, number>>({});

  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setLoaded(null);
    const branch = encodeURIComponent(branchId);
    void api.get<InventoryBalancesReport>(`inventory-reports/balances?branchId=${branch}`).then(response => {
      if (!active) return;
      if (response.success && response.data) setLoaded({ branchId, report: response.data });
      else setError(response.message || 'Laporan stok kurang gagal dimuat.');
      setLoading(false);
    });
    // Pemakaian, penjualan, dan barang masuk hanya pelengkap; kegagalannya tidak menghalangi laporan.
    const dateTo = localDateKey();
    const from = new Date(); from.setDate(from.getDate() - (days - 1));
    void api.get<{ rows: SalesUsageRow[]; received?: ReceivedRow[] }>(`inventory-reports/usage?branchId=${branch}&dateFrom=${localDateKey(from)}&dateTo=${dateTo}`).then(response => {
      if (!active) return;
      setUsageRows(response.success && response.data ? response.data.rows || [] : []);
      setReceivedRows(response.success && response.data ? response.data.received || [] : []);
    });
    // Jumlah yang masih dalam Order Barang terbuka mencegah pesan ganda; juga pelengkap.
    if (canSeeRequests) void api.get<Record<string, number>>(`purchase-requests/open-quantities?branchId=${branch}`).then(response => {
      if (active) setOnOrder(response.success && response.data && !Array.isArray(response.data) ? response.data : {});
    }); else setOnOrder({});
    return () => { active = false; };
  }, [branchId, dataUpdatedAt, refreshKey, canSeeRequests, days]);

  const rows = useMemo(() => (loaded?.branchId === branchId ? loaded.report.rows : []), [loaded, branchId]);
  const avgPerWeek = useMemo(() => byKey(usageRows, row => row.avgPerWeek), [usageRows]);
  const soldQty = useMemo(() => byKey(usageRows, row => row.soldQty ?? 0), [usageRows]);
  const receivedQty = useMemo(() => byKey(receivedRows, row => row.receivedQty), [receivedRows]);
  return { rows, avgPerWeek, soldQty, receivedQty, onOrder, loading, error };
}
