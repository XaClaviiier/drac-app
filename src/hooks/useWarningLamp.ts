import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/apiClient';
import { itemStockForBranch } from '../lib/itemStock';
import { isBelowBranchMinimum } from '../lib/reorderRules';
import { buildWarningRows, isAgedUnpaid, summarizeWarnings, type WarningInput } from '../lib/warningLamp';

/** Peringatan cabang aktif, dibatasi ke halaman yang boleh dibuka pengguna. */
export function useWarningLamp(workOrders: WarningInput['workOrders'], today: string) {
  const { data, currentBranchId, hasPermission, isDemoMode } = useApp();
  const inBranch = new Set(data.branches.filter(branch => currentBranchId === 'ALL' ? branch.isActive : branch.id === currentBranchId).map(branch => branch.id));
  const reports = hasPermission('report:view') || hasPermission('report:inventory');
  const can = {
    workOrders: hasPermission('wo:view'),
    negativeStock: hasPermission('item:view') && reports,
    belowMinimum: hasPermission('item:view') && (reports || hasPermission('request:create')),
    invoices: hasPermission('invoice:view'),
    cash: hasPermission('invoice:view') && hasPermission('report:view'),
  };

  const [deposits, setDeposits] = useState<Array<{ branchId: string; unsubmitted: number }>>([]);
  useEffect(() => {
    if (!can.cash || isDemoMode) { setDeposits([]); return undefined; }
    let active = true;
    void api.get('branch-deposits').then(result => {
      if (active && result.success && Array.isArray(result.data?.summary)) setDeposits(result.data.summary);
    });
    return () => { active = false; };
  }, [can.cash, isDemoMode, data.invoices]);

  const warehouseIds = new Set(data.warehouses.filter(warehouse => inBranch.has(warehouse.branchId)).map(warehouse => warehouse.id));
  const rows = buildWarningRows({
    workOrders,
    negativeStock: data.warehouseStocks.filter(row => row.quantity < 0 && warehouseIds.has(row.warehouseId)).length,
    belowMinimum: data.items.filter(item => item.isActive && [...inBranch].some(branchId => isBelowBranchMinimum(item, branchId, itemStockForBranch(item, branchId)))).length,
    agedInvoices: data.invoices.filter(invoice => inBranch.has(invoice.branchId) && isAgedUnpaid(invoice, today)).length,
    unsubmittedCash: deposits.filter(row => inBranch.has(row.branchId)).reduce((sum, row) => sum + Number(row.unsubmitted || 0), 0),
    can,
  });
  return { rows, ...summarizeWarnings(rows) };
}
