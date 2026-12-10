import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { AccurateDocumentTab } from '../../components/AccurateDocumentSideTabs';
import AccurateFormActionRail from '../../components/AccurateFormActionRail';
import { ui } from '../../components/ui/interfaceStandards';
import { workOrderDocumentStatus } from '../../lib/workOrderStatus';
import type { Permission, WorkOrder } from '../../types';
import { isDeletableWorkOrderStatus } from './workOrderListParts';

export interface WorkOrderActionRailProps {
  editingWO: WorkOrder | null;
  workOrderViewOnly: boolean;
  editorHasUnsavedChanges: boolean;
  isAutoRegistering: boolean;
  diagnosisSubmitAction: RefObject<'save' | 'process' | 'invoice' | 'lost'>;
  handleSubmit: () => Promise<void>;
  openActionRailMenu: '' | 'print' | 'more';
  setOpenActionRailMenu: Dispatch<SetStateAction<'' | 'print' | 'more'>>;
  canShowAdminRowActions: boolean;
  canDeleteEditingWorkOrder: boolean;
  handleDelete: (wo: WorkOrder) => void;
  printEditorWorkOrder: () => void;
  printEditorQuotation: () => void;
  shareWorkOrderToWhatsApp: (wo: WorkOrder) => void;
  setDocumentTab: Dispatch<SetStateAction<AccurateDocumentTab>>;
  hasPermission: (perm: Permission) => boolean;
  canEditWorkOrderInActiveBranch: (wo: WorkOrder) => boolean;
  customerVehicleCorrectionUnlocked: boolean;
  setShowCustomerVehicleCorrectionForm: Dispatch<SetStateAction<boolean>>;
  copyWorkOrder: (wo: WorkOrder) => Promise<void>;
}

/** Rail aksi kanan editor WO (Simpan, Cetak, Lampiran, Lain-lain, Hapus) beserta menu Cetak dan Lain-lain. */
export default function WorkOrderActionRail({
  editingWO, workOrderViewOnly, editorHasUnsavedChanges, isAutoRegistering, diagnosisSubmitAction, handleSubmit, openActionRailMenu, setOpenActionRailMenu, canShowAdminRowActions, canDeleteEditingWorkOrder, handleDelete, printEditorWorkOrder, printEditorQuotation, shareWorkOrderToWhatsApp, setDocumentTab, hasPermission, canEditWorkOrderInActiveBranch, customerVehicleCorrectionUnlocked, setShowCustomerVehicleCorrectionForm, copyWorkOrder,
}: WorkOrderActionRailProps) {
  return (
    <>
      <AccurateFormActionRail
        ariaLabel="Aksi Order Kerja"
        className={ui.documentRail}
        save={{
          type: 'button',
          form: 'work-order-entry-form',
          onClick: () => {
            diagnosisSubmitAction.current = 'save';
            void handleSubmit();
          },
          disabled: workOrderViewOnly || (editingWO ? !editorHasUnsavedChanges : isAutoRegistering),
          title: editingWO
            ? (editorHasUnsavedChanges ? 'Simpan & Tutup Order Kerja' : 'Simpan (belum ada perubahan)')
            : 'Simpan Order Kerja',
        }}
        print={{
          onClick: () => setOpenActionRailMenu(openActionRailMenu === 'print' ? '' : 'print'),
          title: 'Cetak / simpan sebagai',
        }}
        attachment={{
          disabled: true,
          title: 'Lampiran belum tersedia untuk Order Kerja',
        }}
        more={{
          onClick: () => setOpenActionRailMenu(openActionRailMenu === 'more' ? '' : 'more'),
          title: 'Lain-lain',
        }}
        remove={canShowAdminRowActions ? {
          onClick: canDeleteEditingWorkOrder && editingWO ? () => handleDelete(editingWO) : undefined,
          disabled: !canDeleteEditingWorkOrder,
          title: !editingWO
            ? 'Register WO terlebih dahulu'
            : editingWO.invoiceId
              ? 'Hapus faktur terlebih dahulu'
              : !isDeletableWorkOrderStatus(editingWO.status)
                ? `WO berstatus ${workOrderDocumentStatus(editingWO)} tidak dapat dihapus`
                : 'Hapus Order Kerja',
        } : undefined}
      />
      {openActionRailMenu && <button type="button" aria-label="Tutup menu aksi" onClick={() => setOpenActionRailMenu('')} className="fixed inset-0 z-[55] cursor-default" />}
      {openActionRailMenu === 'print' && (
        <div className="absolute right-[104px] top-[74px] z-[60] w-56 rounded border border-slate-300 bg-white py-1 text-sm shadow-xl">
          <button type="button" onClick={printEditorWorkOrder} className="block w-full px-3 py-2 text-left hover:bg-blue-50">Cetak Order Kerja (A4)</button>
          <button type="button" onClick={printEditorQuotation} className="block w-full px-3 py-2 text-left hover:bg-blue-50">Cetak Estimasi (A4)</button>
          <button type="button" onClick={printEditorWorkOrder} className="block w-full px-3 py-2 text-left hover:bg-blue-50">Simpan sebagai PDF</button>
          {editingWO && <button type="button" onClick={() => { setOpenActionRailMenu(''); shareWorkOrderToWhatsApp(editingWO); }} className="block w-full px-3 py-2 text-left hover:bg-blue-50">Bagikan Order Kerja</button>}
        </div>
      )}
      {openActionRailMenu === 'more' && (
        <div className="absolute right-[104px] top-[196px] z-[60] w-56 rounded border border-slate-300 bg-white py-1 text-sm shadow-xl">
          <button type="button" onClick={() => { setOpenActionRailMenu(''); setDocumentTab('info'); }} className="block w-full px-3 py-2 text-left hover:bg-green-50">Info lainnya</button>
          {editingWO && hasPermission('payment:view') && <button type="button" onClick={() => { setOpenActionRailMenu(''); setDocumentTab('payment'); }} className="block w-full px-3 py-2 text-left hover:bg-green-50">Pembayaran / Saldo</button>}
          {editingWO && !editingWO.invoiceId && canShowAdminRowActions && canEditWorkOrderInActiveBranch(editingWO) && !customerVehicleCorrectionUnlocked && <button type="button" onClick={() => { setOpenActionRailMenu(''); setShowCustomerVehicleCorrectionForm(true); }} className="block w-full px-3 py-2 text-left hover:bg-green-50">Koreksi Customer/Kendaraan</button>}
          {editingWO && <button type="button" onClick={() => { setOpenActionRailMenu(''); void copyWorkOrder(editingWO); }} className="block w-full px-3 py-2 text-left hover:bg-green-50">Salin ringkasan WO</button>}
        </div>
      )}
    </>
  );
}
