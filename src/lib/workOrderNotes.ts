import type { WorkOrder } from '../types';

export interface WorkOrderNoteEntry {
  id: string;
  at: string;
  author: string;
  text: string;
}

const LEGACY_PREFIX = 'legacy-';

/** Catatan lama yang tersimpan di kolom WO (`notes`, `complaintComment`) sebelum ada riwayat catatan. */
export function legacyWorkNoteEntries(
  wo: Pick<WorkOrder, 'id' | 'date' | 'notes' | 'complaintComment' | 'updatedAt' | 'createdAt' | 'technicianName' | 'createdByName'>,
): WorkOrderNoteEntry[] {
  const at = wo.updatedAt || wo.createdAt || `${wo.date}T12:00:00`;
  const author = wo.technicianName || wo.createdByName || 'Catatan sebelumnya';
  return [
    ...(wo.notes?.trim() ? [{ id: `${LEGACY_PREFIX}note-${wo.id}`, at, author, text: wo.notes.trim() }] : []),
    ...(wo.complaintComment?.trim() ? [{ id: `${LEGACY_PREFIX}comment-${wo.id}`, at, author, text: wo.complaintComment.trim() }] : []),
  ];
}

/** Riwayat dari server di atas, catatan yang baru ditambah di sesi ini, lalu catatan lama paling bawah. */
export function mergeSavedWorkNotes(saved: WorkOrderNoteEntry[], previous: WorkOrderNoteEntry[]): WorkOrderNoteEntry[] {
  return [
    ...saved,
    ...previous.filter(entry => !entry.id.startsWith(LEGACY_PREFIX)),
    ...previous.filter(entry => entry.id.startsWith(LEGACY_PREFIX)),
  ];
}
