import type { Customer, CustomerPerson, WorkOrder } from '../types';
import type { WorkOrderAttentionKind } from './workOrderAttention';
import { localDateKey } from './date';

export type WorkOrderPeriod = 'all' | 'today' | '7days' | 'thisMonth' | 'lastMonth' | 'custom';
export type WorkOrderAttentionFilter = 'all' | 'attention' | 'overdue' | WorkOrderAttentionKind;
export type WorkOrderStatusFilter = '' | 'active' | 'inactive' | WorkOrder['status'] | string;
export type DateRange = { from: string; to: string };

/** Rentang tanggal (YYYY-MM-DD) untuk periode daftar WO; string kosong berarti tanpa batas. */
export function workOrderPeriodRange(period: WorkOrderPeriod, todayDate: string, dateFrom: string, dateTo: string, now: Date = new Date()): DateRange {
  if (period === 'today') return { from: todayDate, to: todayDate };
  if (period === '7days') {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { from: localDateKey(start), to: todayDate };
  }
  if (period === 'thisMonth') return { from: localDateKey(new Date(now.getFullYear(), now.getMonth(), 1)), to: todayDate };
  if (period === 'lastMonth') {
    return {
      from: localDateKey(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
      to: localDateKey(new Date(now.getFullYear(), now.getMonth(), 0)),
    };
  }
  if (period === 'custom') return { from: dateFrom, to: dateTo || dateFrom };
  return { from: '', to: '' };
}

export interface WorkOrderListCriteria {
  range: DateRange;
  searchTerm: string;
  status: WorkOrderStatusFilter;
  attention: WorkOrderAttentionFilter;
}

export interface WorkOrderListLookups {
  customersById: ReadonlyMap<string, Pick<Customer, 'customerCode' | 'name' | 'companyName' | 'phone' | 'email' | 'primaryContactId'>>;
  contactsById: ReadonlyMap<string, Pick<CustomerPerson, 'name' | 'phone'>>;
  attentionByWorkOrderId: ReadonlyMap<string, { kind: WorkOrderAttentionKind }>;
}

const normalizeSearch = (value: string) => value.toLocaleLowerCase('id-ID').replace(/[^a-z0-9]/g, '');

/** Saring daftar WO (periode, pencarian, status, perhatian) lalu urutkan terbaru dulu. */
export function filterWorkOrderList<T extends WorkOrder>(workOrders: readonly T[], criteria: WorkOrderListCriteria, lookups: WorkOrderListLookups): T[] {
  const { range, status, attention: attentionFilter } = criteria;
  const query = normalizeSearch(criteria.searchTerm.trim());
  return workOrders
    .filter((wo) => {
      const workOrderDate = wo.date.slice(0, 10);
      const dateMatch = (!range.from || workOrderDate >= range.from) && (!range.to || workOrderDate <= range.to);
      if (!dateMatch) return false;

      const customer = wo.customerRefId ? lookups.customersById.get(wo.customerRefId) : undefined;
      const primary = customer?.primaryContactId ? lookups.contactsById.get(customer.primaryContactId) : undefined;
      const searchValues = [
        wo.woNumber,
        wo.customerId,
        wo.customerName,
        customer?.customerCode,
        customer?.name,
        customer?.companyName,
        primary?.name,
        primary?.phone,
        customer?.phone,
        customer?.email,
        wo.driverName,
        wo.driverPhone,
        wo.approvalContactName,
        wo.approvalContactPhone,
        wo.billingContactName,
        wo.billingContactPhone,
        wo.plateNumber,
        wo.vehicleInfo,
      ];
      const matchesSearch = !query || searchValues.some(value => normalizeSearch(String(value || '')).includes(query));
      const matchesStatus = !status
        || (status === 'active' && ['Register', 'Proses'].includes(wo.status))
        || (status === 'inactive' && ['Selesai', 'Closed'].includes(wo.status))
        || wo.status === status;
      const attention = lookups.attentionByWorkOrderId.get(wo.id);
      const matchesAttention = attentionFilter === 'all'
        || (attentionFilter === 'attention' && Boolean(attention))
        || (attentionFilter === 'overdue' && (attention?.kind === 'register' || attention?.kind === 'process'))
        || attention?.kind === attentionFilter;
      return matchesSearch && matchesStatus && matchesAttention;
    })
    .sort((a, b) => {
      // Terbaru dulu: tanggal menurun, lalu nomor WO menurun untuk tanggal yang sama.
      const dateCompare = b.date.localeCompare(a.date);
      if (dateCompare !== 0) return dateCompare;
      return b.woNumber.localeCompare(a.woNumber);
    });
}
