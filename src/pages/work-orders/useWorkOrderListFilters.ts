import { useMemo, useState } from 'react';
import { workOrderPeriodRange, type WorkOrderAttentionFilter, type WorkOrderPeriod } from '../../lib/workOrderListFilter';

/**
 * State filter daftar WO: pencarian, status, perhatian, dan periode tanggal.
 * Nama setter sengaja sama dengan nama lama di halaman karena efek tautan
 * dashboard dan reset filter memanggilnya langsung.
 */
export function useWorkOrderListFilters(todayDate: string) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterAttention, setFilterAttention] = useState<WorkOrderAttentionFilter>('all');
  const [periodFilter, setPeriodFilter] = useState<WorkOrderPeriod>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const periodRange = useMemo(
    () => workOrderPeriodRange(periodFilter, todayDate, dateFrom, dateTo),
    [periodFilter, todayDate, dateFrom, dateTo],
  );

  const setWorkOrderFromDate = (value: string) => {
    setPeriodFilter(value ? 'custom' : 'all');
    setDateFrom(value);
    if (!value || (dateTo && dateTo < value)) setDateTo('');
  };
  const setWorkOrderToDate = (value: string) => {
    setPeriodFilter(value || dateFrom ? 'custom' : 'all');
    setDateTo(value);
  };
  const activeFilterCount = Number(Boolean(filterStatus)) + Number(filterAttention !== 'all');

  return {
    searchTerm, setSearchTerm,
    filterStatus, setFilterStatus,
    filterAttention, setFilterAttention,
    periodFilter, setPeriodFilter,
    dateFrom, setDateFrom,
    dateTo, setDateTo,
    periodRange,
    setWorkOrderFromDate, setWorkOrderToDate,
    activeFilterCount,
  };
}
