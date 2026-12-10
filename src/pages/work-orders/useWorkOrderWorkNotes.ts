import { useEffect, useState } from 'react';
import { api } from '../../lib/apiClient';
import { legacyWorkNoteEntries, mergeSavedWorkNotes, type WorkOrderNoteEntry } from '../../lib/workOrderNotes';
import type { WorkOrder } from '../../types';

interface Options {
  editingWO: WorkOrder | null;
  isDemoMode: boolean;
  /** Nama penulis catatan baru di mode demo (server mengisi sendiri di mode normal). */
  noteAuthor: string;
}

/** Riwayat catatan teknisi di tab Info lainnya editor WO: muat, tambah, dan reset saat editor dibuka. */
export default function useWorkOrderWorkNotes({ editingWO, isDemoMode, noteAuthor }: Options) {
  const [workNoteDraft, setWorkNoteDraft] = useState('');
  const [workNoteModalOpen, setWorkNoteModalOpen] = useState(false);
  const [workNoteEntries, setWorkNoteEntries] = useState<WorkOrderNoteEntry[]>([]);
  const [isAddingWorkNote, setIsAddingWorkNote] = useState(false);
  const [workNoteError, setWorkNoteError] = useState('');

  useEffect(() => {
    if (!editingWO?.id || isDemoMode) return;
    let active = true;
    void api.get<WorkOrderNoteEntry[]>(`work-orders/${encodeURIComponent(editingWO.id)}/notes`)
      .then(result => {
        if (!active) return;
        if (!result?.success) throw new Error(result?.message || 'Riwayat catatan gagal dimuat.');
        const savedNotes = Array.isArray(result.data) ? result.data : [];
        setWorkNoteEntries(previous => mergeSavedWorkNotes(savedNotes, previous));
      })
      .catch((error: any) => {
        if (active) setWorkNoteError(error?.message || 'Riwayat catatan gagal dimuat.');
      });
    return () => { active = false; };
  }, [editingWO?.id, isDemoMode]);

  /** Dipanggil saat editor dibuka: isi catatan lama WO (atau kosong untuk WO baru) dan bersihkan draf. */
  const resetWorkNotes = (wo: WorkOrder | null) => {
    setWorkNoteEntries(wo ? legacyWorkNoteEntries(wo) : []);
    setWorkNoteDraft('');
    setWorkNoteError('');
  };

  const addWorkNote = async () => {
    const note = workNoteDraft.trim();
    if (!note || !editingWO || isAddingWorkNote) return;
    setIsAddingWorkNote(true);
    setWorkNoteError('');
    try {
      let entry: WorkOrderNoteEntry;
      if (isDemoMode) {
        entry = { id: crypto.randomUUID(), at: new Date().toISOString(), author: noteAuthor, text: note };
      } else {
        const result = await api.create(`work-orders/${encodeURIComponent(editingWO.id)}/notes`, { note });
        if (!result?.success || !result.data) throw new Error(result?.message || result?.error || 'Catatan gagal disimpan.');
        entry = result.data;
      }
      setWorkNoteEntries(previous => [entry, ...previous]);
      setWorkNoteDraft('');
      setWorkNoteModalOpen(false);
    } catch (error: any) {
      setWorkNoteError(error?.message || 'Catatan teknisi gagal disimpan. Silakan coba lagi.');
    } finally {
      setIsAddingWorkNote(false);
    }
  };

  return {
    workNoteDraft, setWorkNoteDraft, workNoteModalOpen, setWorkNoteModalOpen, workNoteEntries,
    isAddingWorkNote, workNoteError, setWorkNoteError, addWorkNote, resetWorkNotes,
  };
}
