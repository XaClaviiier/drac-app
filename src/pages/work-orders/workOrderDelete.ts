import { workOrderDocumentStatus } from '../../lib/workOrderStatus';
import type { WorkOrder } from '../../types';
import { isDeletableWorkOrderStatus } from './workOrderListParts';

export type DeleteNotice = { title: string; message: string };

/** Alasan WO tidak boleh dihapus permanen, atau null bila boleh. Faktur dicek lebih dulu dari status. */
export const deleteBlockNotice = (wo: WorkOrder): DeleteNotice | null => {
  if (wo.invoiceId) {
    return {
      title: 'WO Tidak Dapat Dihapus',
      message: `WO ${wo.woNumber} sudah terhubung dengan Faktur ${wo.invoiceNumber || '-'}. Hapus pembayaran dan faktur terlebih dahulu.`,
    };
  }
  if (!isDeletableWorkOrderStatus(wo.status)) {
    return {
      title: 'WO Tidak Dapat Dihapus',
      message: `WO ${wo.woNumber} berstatus ${workOrderDocumentStatus(wo)} dan tidak dapat dihapus permanen. Gunakan pembatalan atau arsip agar histori tetap tersimpan.`,
    };
  }
  return null;
};
