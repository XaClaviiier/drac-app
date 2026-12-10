import { useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  applyCompletionBillingTreatment, buildCompletedWorkOrder, completionFormFromWorkOrder, EMPTY_COMPLETION_FORM, validateCompletion, type CompletionForm,
} from '../../lib/workOrderCompletion';
import type { BillingTreatment, User, WorkOrder } from '../../types';
import type { WorkOrderEditorForm } from './workOrderEditorTypes';

interface Options {
  showModal: boolean;
  editingWO: WorkOrder | null;
  formData: WorkOrderEditorForm;
  totalServices: number;
  currentUser: User | null;
  updateWorkOrder: (id: string, wo: WorkOrder) => Promise<WorkOrder>;
  canEditWorkOrderInActiveBranch: (wo: WorkOrder) => boolean;
  requireEditableWorkOrder: (wo: WorkOrder) => boolean;
  setEditingWO: Dispatch<SetStateAction<WorkOrder | null>>;
  setFormData: Dispatch<SetStateAction<WorkOrderEditorForm>>;
  setDetailWO: Dispatch<SetStateAction<WorkOrder | null>>;
  setSuccessMsg: (message: string) => void;
  editorBaselineFingerprint: MutableRefObject<string>;
  workOrderEditorFingerprint: (source: Partial<WorkOrder>) => string;
  showAccurateNotice: (message: string, title?: string) => void;
}

/** Dialog Penyelesaian WO dan editor catatan hasil kerja (keluhan + hasil). */
export default function useWorkOrderCompletion({
  showModal, editingWO, formData, totalServices, currentUser, updateWorkOrder,
  canEditWorkOrderInActiveBranch, requireEditableWorkOrder, setEditingWO, setFormData, setDetailWO, setSuccessMsg,
  editorBaselineFingerprint, workOrderEditorFingerprint, showAccurateNotice,
}: Options) {
  const [completionWO, setCompletionWO] = useState<WorkOrder | null>(null);
  const [completionForm, setCompletionForm] = useState<CompletionForm>(EMPTY_COMPLETION_FORM);
  const [completionError, setCompletionError] = useState('');
  const [isCompletingWO, setIsCompletingWO] = useState(false);
  const [workResultEditor, setWorkResultEditor] = useState<WorkOrder | null>(null);
  const [workComplaintText, setWorkComplaintText] = useState('');
  const [workResultText, setWorkResultText] = useState('');
  const [isSavingWorkResult, setIsSavingWorkResult] = useState(false);

  const openCompletionModal = (wo: WorkOrder) => {
    const latestWorkOrder = showModal && editingWO?.id === wo.id
      ? { ...wo, ...formData, total: totalServices }
      : wo;
    if (!requireEditableWorkOrder(latestWorkOrder)) return;
    setCompletionWO(latestWorkOrder);
    setCompletionForm(completionFormFromWorkOrder(latestWorkOrder));
    setCompletionError('');
  };

  const closeCompletionModal = () => {
    if (isCompletingWO) return;
    setCompletionWO(null);
    setCompletionError('');
  };

  const changeCompletionBillingTreatment = (billingTreatment: BillingTreatment) => {
    setCompletionWO(current => current ? applyCompletionBillingTreatment(current, billingTreatment) : current);
    setCompletionError('');
  };

  const changeCompletionForm = (patch: Partial<CompletionForm>) => {
    setCompletionForm(current => ({ ...current, ...patch }));
    setCompletionError('');
  };

  const completeWorkOrder = async () => {
    if (!completionWO || isCompletingWO) return;
    if (!requireEditableWorkOrder(completionWO)) return;
    const validation = validateCompletion(completionWO, completionForm);
    if (!validation.ok) {
      setCompletionError(validation.error);
      return;
    }

    setIsCompletingWO(true);
    setCompletionError('');
    try {
      const completed = buildCompletedWorkOrder(completionWO, completionForm, validation.measurements, currentUser, new Date().toISOString());
      const savedWorkOrder = await updateWorkOrder(completionWO.id, completed);
      setEditingWO(current => current?.id === savedWorkOrder.id ? savedWorkOrder : current);
      setFormData(current => current && editingWO?.id === savedWorkOrder.id ? {
        ...current,
        status: savedWorkOrder.status,
        services: savedWorkOrder.services,
        billingTreatment: savedWorkOrder.billingTreatment || 'normal',
        technicianId: savedWorkOrder.technicianId || '',
        technicianName: savedWorkOrder.technicianName || '',
        finalTemperature: savedWorkOrder.finalTemperature,
        finalLp: savedWorkOrder.finalLp,
        finalHp: savedWorkOrder.finalHp,
        findings: savedWorkOrder.findings || '',
      } : current);
      editorBaselineFingerprint.current = workOrderEditorFingerprint(savedWorkOrder);
      setDetailWO(current => current?.id === savedWorkOrder.id ? savedWorkOrder : current);
      setSuccessMsg(`${completionWO.woNumber} berhasil diselesaikan. Selanjutnya dapat dibuatkan faktur.`);
      setTimeout(() => setSuccessMsg(''), 4000);
      setCompletionWO(null);
    } catch (error: any) {
      setCompletionError(error?.message || 'WO gagal diselesaikan. Periksa data lalu coba lagi.');
    } finally {
      setIsCompletingWO(false);
    }
  };

  const canEditWorkResult = (wo: WorkOrder) => (
    canEditWorkOrderInActiveBranch(wo) && wo.status !== 'Closed' && !wo.invoiceId
  );

  const openWorkResultEditor = (wo: WorkOrder) => {
    if (!requireEditableWorkOrder(wo)) return;
    setWorkResultEditor(wo);
    setWorkComplaintText(wo.description || '');
    setWorkResultText(wo.findings || '');
  };

  const closeWorkResultEditor = () => {
    if (isSavingWorkResult) return;
    setWorkResultEditor(null);
    setWorkComplaintText('');
    setWorkResultText('');
  };

  const saveWorkResult = async () => {
    if (!workResultEditor || isSavingWorkResult) return;
    if (!requireEditableWorkOrder(workResultEditor)) return;
    const complaint = workComplaintText.trim();
    if (!complaint) {
      showAccurateNotice('Keluhan pelanggan wajib diisi.');
      return;
    }
    setIsSavingWorkResult(true);
    try {
      const trimmed = workResultText.trim();
      const nextWorkOrder: WorkOrder = {
        ...workResultEditor,
        description: complaint,
        findings: trimmed,
      };
      const savedWorkOrder = await updateWorkOrder(workResultEditor.id, nextWorkOrder);
      setDetailWO(current => current?.id === workResultEditor.id ? savedWorkOrder : current);
      setSuccessMsg(`Catatan ${workResultEditor.woNumber} berhasil disimpan.`);
      setTimeout(() => setSuccessMsg(''), 3000);
      closeWorkResultEditor();
    } catch (error: any) {
      showAccurateNotice(error?.message || 'Gagal menyimpan catatan.');
    } finally {
      setIsSavingWorkResult(false);
    }
  };

  return {
    completionWO, completionForm, completionError, isCompletingWO,
    openCompletionModal, closeCompletionModal, changeCompletionBillingTreatment, changeCompletionForm, completeWorkOrder,
    workResultEditor, workComplaintText, setWorkComplaintText, workResultText, setWorkResultText, isSavingWorkResult,
    canEditWorkResult, openWorkResultEditor, closeWorkResultEditor, saveWorkResult,
  };
}
