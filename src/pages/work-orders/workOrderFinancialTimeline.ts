import type { AccurateDocumentTab } from '../../components/AccurateDocumentSideTabs';
import type { WorkOrder } from '../../types';
import type { WorkOrderFinancialTimeline } from './workOrderEditorTypes';

export const EMPTY_FINANCIAL_TIMELINE: WorkOrderFinancialTimeline = { woId: '', invoice: null, payments: [], paymentAudits: [], canViewPayments: false };

/** WO yang timeline faktur/pembayarannya perlu dimuat: detail WO, atau editor saat tab Info lainnya/Pembayaran. */
export function financialTimelineTarget<T extends Pick<WorkOrder, 'id'>>(
  detailWO: T | null,
  editingWO: T | null,
  documentTab: AccurateDocumentTab,
): T | null {
  return detailWO || (documentTab === 'payment' || documentTab === 'info' ? editingWO : null);
}

/** Timeline hanya dipakai bila memang milik WO itu; selain itu kosong. */
export function financialTimelineFor(timeline: WorkOrderFinancialTimeline, woId: string): WorkOrderFinancialTimeline {
  return timeline.woId === woId ? timeline : EMPTY_FINANCIAL_TIMELINE;
}
