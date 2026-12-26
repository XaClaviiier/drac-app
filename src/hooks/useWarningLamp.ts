import { useApp } from '../context/AppContext';
import { itemStockForBranch } from '../lib/itemStock';
import { isBelowBranchMinimum } from '../lib/reorderRules';
import { buildWarningRows, isAgedUnpaid, summarizeWarnings, type WarningInput } from '../lib/warningLamp';

/** Peringatan cabang aktif, dibatasi ke halaman yang boleh dibuka pengguna. */
export function useWarningLamp(workOrders: WarningInput['workOrders'], today: string) {
  const { data, currentBranchId, hasPermission } = useApp();
  const inBranch = new Set(data.branches.filter(branch => currentBranchId === 'ALL' ? branch.isActive : branch.id === currentBranchId).map(branch => branch.id));
  const reports = hasPermission('report:view') || hasPermission('report:inventory');
  const can = {
    workOrders: hasPermission('wo:view'),
    negativeStock: hasPermission('item:view') && reports,
    belowMinimum: hasPermission('item:view') && (reports || hasPermission('request:create')),
    invoices: hasPermission('invoice:view'),
  };

  const warehouseIds = new Set(data.warehouses.filter(warehouse => inBranch.has(warehouse.branchId)).map(warehouse => warehouse.id));
  const rows = buildWarningRows({
    workOrders,
    negativeStock: data.warehouseStocks.filter(row => row.quantity < 0 && warehouseIds.has(row.warehouseId)).length,
    belowMinimum: data.items.filter(item => item.isActive && [...inBranch].some(branchId => isBelowBranchMinimum(item, branchId, itemStockForBranch(item, branchId)))).length,
    agedInvoices: data.invoices.filter(invoice => inBranch.has(invoice.branchId) && isAgedUnpaid(invoice, today)).length,
    can,
  });
  return { rows, ...summarizeWarnings(rows) };
}
