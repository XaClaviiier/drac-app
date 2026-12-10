import { useEffect, useState } from 'react';
import type { AccurateDocumentTab } from '../../components/AccurateDocumentSideTabs';
import { api } from '../../lib/apiClient';
import type { WorkOrder } from '../../types';
import type { WorkOrderFinancialTimeline } from './workOrderEditorTypes';
import { EMPTY_FINANCIAL_TIMELINE, financialTimelineTarget } from './workOrderFinancialTimeline';

interface Options {
  detailWO: WorkOrder | null;
  editingWO: WorkOrder | null;
  documentTab: AccurateDocumentTab;
}

/** Faktur, pembayaran, dan audit pembayaran WO untuk detail WO serta tab Info lainnya/Pembayaran editor. */
export default function useWorkOrderFinancialTimeline({ detailWO, editingWO, documentTab }: Options) {
  const [financialTimeline, setFinancialTimeline] = useState<WorkOrderFinancialTimeline>(EMPTY_FINANCIAL_TIMELINE);
  const [financialTimelineLoading, setFinancialTimelineLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timelineTarget = financialTimelineTarget(detailWO, editingWO, documentTab);
    if (!timelineTarget) {
      setFinancialTimeline(EMPTY_FINANCIAL_TIMELINE);
      setFinancialTimelineLoading(false);
      return () => { cancelled = true; };
    }
    setFinancialTimeline(EMPTY_FINANCIAL_TIMELINE);
    setFinancialTimelineLoading(true);
    void api.get<WorkOrderFinancialTimeline>(`work-orders/${timelineTarget.id}/timeline`).then(result => {
      if (cancelled) return;
      if (result.success && result.data) setFinancialTimeline(result.data);
      setFinancialTimelineLoading(false);
    });
    return () => { cancelled = true; };
    // Muat ulang hanya saat WO atau tab berubah, bukan setiap objek WO baru dari refresh data.
  }, [detailWO?.id, documentTab, editingWO?.id]);

  return { financialTimeline, financialTimelineLoading };
}
