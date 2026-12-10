export type WorkOrderTimelineEvent = { at: string; title: string; description: string; tone: string; linkedWoId?: string };

/** Judul event timeline WO; event lanjutan menautkan ke WO asal/tujuan di tab baru. */
export const renderWorkOrderEventTitle = (event: { title: string; linkedWoId?: string }) => event.linkedWoId
  ? <a href={`/workorders?view=${encodeURIComponent(event.linkedWoId)}`} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">{event.title}</a>
  : event.title;
