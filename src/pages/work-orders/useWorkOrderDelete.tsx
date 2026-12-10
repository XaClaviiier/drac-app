import { useState } from 'react';
import AccurateNotificationDialog from '../../components/AccurateNotificationDialog';
import type { WorkOrder } from '../../types';
import { deleteBlockNotice, type DeleteNotice } from './workOrderDelete';

interface Options {
  editingWO: WorkOrder | null;
  deleteWorkOrder: (id: string) => Promise<unknown>;
  closeDetailTab: (woId: string) => void;
  handleCloseModal: () => void;
  setSuccessMsg: (message: string) => void;
}

/** Konfirmasi hapus WO dan pemberitahuan bila WO tidak boleh dihapus. `deleteDialogs` dirender halaman. */
export default function useWorkOrderDelete({ editingWO, deleteWorkOrder, closeDetailTab, handleCloseModal, setSuccessMsg }: Options) {
  const [deleteDialogWO, setDeleteDialogWO] = useState<WorkOrder | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<DeleteNotice | null>(null);
  const [isDeletingWO, setIsDeletingWO] = useState(false);

  const handleDelete = (wo: WorkOrder) => {
    const blocked = deleteBlockNotice(wo);
    if (blocked) {
      setDeleteNotice(blocked);
      return;
    }
    setDeleteDialogWO(wo);
  };

  const confirmDeleteWorkOrder = async () => {
    if (!deleteDialogWO || isDeletingWO) return;
    const wo = deleteDialogWO;
    setIsDeletingWO(true);
    try {
      await deleteWorkOrder(wo.id);
      setDeleteDialogWO(null);
      closeDetailTab(wo.id);
      if (editingWO?.id === wo.id) handleCloseModal();
      setSuccessMsg(`${wo.woNumber} berhasil dihapus.`);
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err: any) {
      setDeleteDialogWO(null);
      setDeleteNotice({
        title: 'Terjadi Permasalahan pada Pemrosesan',
        message: err?.message || `${wo.woNumber} gagal dihapus.`,
      });
    } finally {
      setIsDeletingWO(false);
    }
  };

  const deleteDialogs = (
    <>
      <AccurateNotificationDialog
        open={Boolean(deleteDialogWO)}
        title="Konfirmasi Penghapusan"
        confirmLabel="Hapus"
        cancelLabel="Batal"
        destructive
        busy={isDeletingWO}
        onClose={() => !isDeletingWO && setDeleteDialogWO(null)}
        onConfirm={() => void confirmDeleteWorkOrder()}
      >
        <p>Hapus <strong className="font-mono text-gray-950">{deleteDialogWO?.woNumber}</strong>?</p>
        <p className="mt-1 text-gray-600">Data layanan pada WO ini juga akan dihapus dan tindakan ini tidak dapat dibatalkan.</p>
      </AccurateNotificationDialog>

      <AccurateNotificationDialog
        open={Boolean(deleteNotice)}
        title={deleteNotice?.title || 'Terjadi Permasalahan pada Pemrosesan'}
        onClose={() => setDeleteNotice(null)}
        onConfirm={() => setDeleteNotice(null)}
      >
        <p>{deleteNotice?.message}</p>
      </AccurateNotificationDialog>
    </>
  );

  return { handleDelete, deleteDialogs };
}
