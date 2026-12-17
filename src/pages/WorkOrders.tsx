import { formatItemName, isItemNameUpper } from '../lib/itemNameFormat';
import { useState, useMemo, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Wrench, X, FileText, CheckCircle2, List, Lightbulb } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { BillingTreatment, Customer, Vehicle, WorkOrder, WorkOrderService } from '../types';
import { isGoodwill, validBillingTotal, invoiceStatusLabel } from '../lib/billingTreatment';
import { printSalesDocument } from '../lib/salesInvoicePrint';
import { localDateKey } from '../lib/date';
import { lockedBackdateValues, type BackdateValues } from '../lib/backdateLock';
import { childTabClass, ui } from '../components/ui/interfaceStandards';
import { DEFAULT_LOST_SALES_REASONS } from '../lib/workOrderRules';
import type { AccurateDocumentTab } from '../components/AccurateDocumentSideTabs';
import DocumentSheet from '../components/document/DocumentSheet';
import useAccurateDialogs from '../hooks/useAccurateDialogs';
import { useAccurateDocumentCanvas } from '../lib/useAccurateDocumentCanvas';
import { buildWorkOrderAttentionItems, WORK_ORDER_ATTENTION_LABELS, type WorkOrderAttentionKind } from '../lib/workOrderAttention';
import { isTransferredWorkOrder, workOrderDocumentStatus, workOrderStatusLabel } from '../lib/workOrderStatus';
import { timelineStageFromReason } from '../lib/workOrderTimeline';
import { canReuseEstimateService } from '../lib/workOrderEstimate';
import { formatVehicleCompatibility } from '../components/VehicleCompatibilityPicker';
import { compatibilityBadgeForRank, compareCompatibilityRanks, rankItemVehicleCompatibility } from '../lib/vehicleCompatibility';
import { useMinuteClock } from '../hooks/useMinuteClock';
import ComplaintTemplateEditor from './work-orders/ComplaintTemplateEditor';
import useComplaintTemplates from './work-orders/useComplaintTemplates';
import useWorkOrderDelete from './work-orders/useWorkOrderDelete';
import useWorkOrderServiceSearch from './work-orders/useWorkOrderServiceSearch';
import { useDismissOnOutside } from '../hooks/useDismissOnOutside';
import StatusChangeDialog from './work-orders/StatusChangeDialog';
import TechnicianPickDialog from './work-orders/TechnicianPickDialog';
import ContinueWorkOrderDialog from './work-orders/ContinueWorkOrderDialog';
import CompletionDialog from './work-orders/CompletionDialog';
import WorkResultEditorDialog from './work-orders/WorkResultEditorDialog';
import useWorkOrderCompletion from './work-orders/useWorkOrderCompletion';
import ServiceEditorDialog from './work-orders/ServiceEditorDialog';
import { useCloseActionMenusOnOutsideClick } from './work-orders/actionMenu';
import { describeServiceLineMaster } from '../lib/serviceLineMaster';
import ActiveWorkOrderConflictDialog from './work-orders/ActiveWorkOrderConflictDialog';
import ProcessingIssuesDialog from './work-orders/ProcessingIssuesDialog';
import LinkedServiceDetailDialog from './work-orders/LinkedServiceDetailDialog';
import QuickAddItemDialog from './work-orders/QuickAddItemDialog';
import WorkOrderColumnPicker from './work-orders/WorkOrderColumnPicker';
import WorkOrderListToolbar from './work-orders/WorkOrderListToolbar';
import useCustomerVehicleCorrection from './work-orders/useCustomerVehicleCorrection';
import useWorkOrderQuickContact from './work-orders/useWorkOrderQuickContact';
import useWorkOrderWorkNotes from './work-orders/useWorkOrderWorkNotes';
import useWorkOrderFinancialTimeline from './work-orders/useWorkOrderFinancialTimeline';
import { financialTimelineFor } from './work-orders/workOrderFinancialTimeline';
import WorkOrderDiagnosisMeasurements from './work-orders/WorkOrderDiagnosisMeasurements';
import WorkOrderSummaryFooter from './work-orders/WorkOrderSummaryFooter';
import WorkOrderVisitContacts from './work-orders/WorkOrderVisitContacts';
import WorkOrderCorrectionReasonForm from './work-orders/WorkOrderCorrectionReasonForm';
import WorkOrderDiagnosisSummary from './work-orders/WorkOrderDiagnosisSummary';
import WorkOrderBranchRequiredNotice from './work-orders/WorkOrderBranchRequiredNotice';
import WorkOrderActionRail from './work-orders/WorkOrderActionRail';
import WorkOrderEditorMobileHeader from './work-orders/WorkOrderEditorMobileHeader';
import WorkOrderMobileDateTime from './work-orders/WorkOrderMobileDateTime';
import WorkOrderComplaintActions from './work-orders/WorkOrderComplaintActions';
import WorkOrderPartyFields from './work-orders/WorkOrderPartyFields';
import WorkOrderServiceLines from './work-orders/WorkOrderServiceLines';
import WorkOrderServicePicker from './work-orders/WorkOrderServicePicker';
import WorkOrderMobileFooter from './work-orders/WorkOrderMobileFooter';
import WorkOrderInfoPane from './work-orders/WorkOrderInfoPane';
import WorkOrderEstimatePane from './work-orders/WorkOrderEstimatePane';
import WorkOrderPaymentPane from './work-orders/WorkOrderPaymentPane';
import type { WorkOrderEditorForm } from './work-orders/workOrderEditorTypes';
import WorkOrderDesktopTable from './work-orders/WorkOrderDesktopTable';
import WorkOrderMobileList from './work-orders/WorkOrderMobileList';
import { isDeletableWorkOrderStatus } from './work-orders/workOrderListParts';
import { sortWorkOrderRows, useWorkOrderListColumns } from './work-orders/workOrderListColumns';
import { useWorkOrderListFilters } from './work-orders/useWorkOrderListFilters';
import { filterWorkOrderList } from '../lib/workOrderListFilter';
import WorkOrderDetailView from './work-orders/WorkOrderDetailView';
import { parseEstimatedDurationMinutes } from '../lib/statusChangeRules';
import { useUnsavedEditorGuard } from '../hooks/useUnsavedEditorGuard';
import { formatBusinessDate, localTimeKey } from '../lib/format';
import { cleanPackageLabel, isPackageMemberLine, lineTotal, packageMembersAfter } from '../lib/documentLines';

// Layanan yang sering digunakan akan diambil otomatis dari Master Barang & Jasa (Type: Jasa / Group)

const DEFAULT_WORK_ORDER_DOCUMENT_TAB: AccurateDocumentTab = 'details';

// Kontrak UI WO ini disengaja: tampilan WO baru, buka, dan edit memakai satu
// kanvas baku. Ubah versinya hanya jika perubahan standar WO memang disetujui.
const WORK_ORDER_UI_STANDARD_VERSION = 'wo-canonical-2026-12-14';
const WO_ENTRY_GUIDANCE_ISSUES = ['Pelanggan harus diisi', 'Kendaraan harus diisi', 'Keluhan pelanggan harus diisi'] as const;
const OPERATIONAL_TIMELINE_STAGES = {
  diagnosis: { title: 'Diagnosa', tone: 'bg-orange-500' },
  approval: { title: 'Tunggu Persetujuan', tone: 'bg-amber-500' },
  parts: { title: 'Tunggu Parts', tone: 'bg-violet-600' },
  working: { title: 'Dikerjakan', tone: 'bg-blue-600' },
} as const;

const workOrderEditorFingerprint = (source: Partial<WorkOrder>) => JSON.stringify({
  billingTreatment: source.billingTreatment || 'normal',
  date: source.date || '',
  transactionTime: String(source.transactionTime || '').slice(0, 5),
  customerRefId: source.customerRefId || '',
  customerId: source.customerId || '',
  customerName: source.customerName || '',
  vehicleRefId: source.vehicleRefId || '',
  plateNumber: source.plateNumber || '',
  vehicleInfo: source.vehicleInfo || '',
  driverContactId: source.driverContactId || '',
  driverName: source.driverName || '',
  driverPhone: source.driverPhone || '',
  approvalContactId: source.approvalContactId || '',
  billingContactId: source.billingContactId || '',
  description: source.description || '',
  complaintComment: source.complaintComment || '',
  quotationNote: source.quotationNote || '',
  diagnosisTemperature: source.diagnosisTemperature ?? null,
  diagnosisLp: source.diagnosisLp ?? null,
  diagnosisHp: source.diagnosisHp ?? null,
  finalTemperature: source.finalTemperature ?? null,
  finalLp: source.finalLp ?? null,
  finalHp: source.finalHp ?? null,
  estimatedDurationMinutes: source.estimatedDurationMinutes ?? null,
  services: (source.services || []).map(service => ({
    id: service.id,
    itemId: service.itemId || '',
    code: service.code || '',
    name: service.name || '',
    description: service.description || '',
    price: Number(service.price || 0),
    qty: Number(service.qty || 0),
  })),
  findings: source.findings || '',
  notes: source.notes || '',
  technicianId: source.technicianId || '',
  technicianName: source.technicianName || '',
  assistantTechnicianIds: source.assistantTechnicianIds || [],
  assistantTechnicianNames: source.assistantTechnicianNames || [],
});


export default function WorkOrders() {
  const attentionNow = useMinuteClock();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    data,
    addWorkOrder, updateWorkOrder, deleteWorkOrder,
    continueWorkOrder, findActiveWoByPlate, changeWorkOrderStatus,
    addItem,
    currentUser, currentBranchId, resolveBranchId, hasPermission, generateDocumentNumber, refreshData, isLoading, isDemoMode,
    setInvoiceReceiptNumber,
  } = useApp();
  const [showModal, setShowModal] = useState(false);
  useAccurateDocumentCanvas(showModal);
  const [explicitWorkOrderViewOnly, setWorkOrderViewOnly] = useState(false);
  const [diagnosisMode, setDiagnosisMode] = useState(false);
  const [serviceEditMode, setServiceEditMode] = useState(false);
  const diagnosisSubmitAction = useRef<'save' | 'process' | 'invoice' | 'lost'>('save');
  const lostSalesReason = useRef('');
  const [continueWO, setContinueWO] = useState<WorkOrder | null>(null);
  const [editingWO, setEditingWO] = useState<WorkOrder | null>(null);
  const [isAutoRegisteredDraft, setIsAutoRegisteredDraft] = useState(false);
  const [isAutoRegistering, setIsAutoRegistering] = useState(false);
  const autoRegisteringRef = useRef(false);
  const [activeWoConflict, setActiveWoConflict] = useState<WorkOrder | null>(null);
  const [technicianPickOpen, setTechnicianPickOpen] = useState(false);
  const [startAfterTechnicianPick, setStartAfterTechnicianPick] = useState(false);
  const [statusDialog, setStatusDialog] = useState<{ wo: WorkOrder; next: WorkOrder['status'] } | null>(null);
  const [estimatedDurationInput, setEstimatedDurationInput] = useState('');
  const [isChangingStatus, setIsChangingStatus] = useState(false);
  const [statusReason, setStatusReason] = useState('');
  const [woDateUnlocked, setWoDateUnlocked] = useState(false);
  const [woBackdateReason, setWoBackdateReason] = useState('');
  const [detailWO, setDetailWO] = useState<WorkOrder | null>(null);
  const [linkedServiceDetail, setLinkedServiceDetail] = useState<WorkOrderService | null>(null);
  const [linkedServiceDetailTab, setLinkedServiceDetailTab] = useState<'detail' | 'info' | 'defer'>('detail');
  const [detailTabIds, setDetailTabIds] = useState<string[]>([]);
  const [lostSalesFollowUp, setLostSalesFollowUp] = useState<WorkOrder | null>(null);
  const [isFollowingUpLostSales, setIsFollowingUpLostSales] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [processingIssues, setProcessingIssues] = useState<string[]>([]);
  const { showAccurateNotice, askAccurateConfirmation, askAccurateText, accurateDialogs } = useAccurateDialogs();
  const {
    customerVehicleCorrectionUnlocked, setCustomerVehicleCorrectionUnlocked,
    showCustomerVehicleCorrectionForm, setShowCustomerVehicleCorrectionForm,
    customerVehicleCorrectionReason, setCustomerVehicleCorrectionReason,
    resetCustomerVehicleCorrection,
  } = useCustomerVehicleCorrection();

  const currentRole = data.roles.find(role => role.id === currentUser?.roleId);
  const canShowAdminRowActions = Boolean(
    currentUser?.isOwner
    || currentRole?.code?.trim().toUpperCase() === 'ADM'
    || /^(owner|admin|administrator)$/i.test((currentRole?.name || currentUser?.roleName || '').trim())
  );
  const isTechnicianIdentity = (roleId?: string, roleName?: string) => {
    const role = data.roles.find(candidate => candidate.id === roleId);
    return role?.code?.trim().toUpperCase() === 'TKN'
      || /teknisi|technician/i.test((role?.name || roleName || '').trim());
  };
  const currentUserIsTechnician = isTechnicianIdentity(currentUser?.roleId, currentUser?.roleName);
  const [showComplaintEditor, setShowComplaintEditor] = useState(false);
  const { complaintTemplates, saveComplaintTemplates } = useComplaintTemplates();
  const [documentTab, setDocumentTab] = useState<AccurateDocumentTab>(DEFAULT_WORK_ORDER_DOCUMENT_TAB);
  const [infoMobilePane, setInfoMobilePane] = useState<'notes' | 'timeline'>('notes');
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [serviceEditor, setServiceEditor] = useState<{
    id: string;
    qty: string;
    price: string;
    description: string;
  } | null>(null);
  const [serviceEditorTab, setServiceEditorTab] = useState<'details' | 'info'>('details');
  const [openActionRailMenu, setOpenActionRailMenu] = useState<'print' | 'more' | ''>('');
  const [mobileProcessMenuOpen, setMobileProcessMenuOpen] = useState(false);

  const openDetailTab = (wo: WorkOrder) => {
    setDetailTabIds(previous => previous.includes(wo.id) ? previous : [...previous, wo.id]);
    setDetailWO(wo);
  };

  const closeDetailTab = (woId: string) => {
    const closingIndex = detailTabIds.indexOf(woId);
    const remainingTabs = detailTabIds.filter(id => id !== woId);
    setDetailTabIds(remainingTabs);
    if (detailWO?.id !== woId) return;
    const fallbackId = remainingTabs[Math.min(Math.max(closingIndex - 1, 0), remainingTabs.length - 1)];
    setDetailWO(data.workOrders.find(wo => wo.id === fallbackId) || null);
  };

  // Detail HP harus mengikuti hasil simpan/refresh terbaru. Tanpa sinkronisasi
  // ini tombol status masih membaca layanan dan total lama setelah Register.
  useEffect(() => {
    if (!detailWO) return;
    const latest = data.workOrders.find((workOrder) => workOrder.id === detailWO.id);
    if (latest && latest !== detailWO) setDetailWO(latest);
  }, [data.workOrders, detailWO?.id]);

  const canEditWorkOrderInActiveBranch = (wo: WorkOrder) => {
    const activeBranch = data.branches.find(branch => branch.id === currentBranchId && branch.isActive);
    const assignedBranchIds = new Set([
      currentUser?.branchId,
      ...(currentUser?.branchIds || []),
    ].filter((branchId): branchId is string => Boolean(branchId && branchId !== 'ALL')));
    const canAccessBranch = Boolean(
      currentUser?.isOwner
      || hasPermission('all_branches')
      || assignedBranchIds.has(wo.branchId)
    );
    // WO yang sudah ditagihkan hanya boleh dikoreksi oleh user yang juga
    // berwenang mengedit faktur. Ini mengikuti pola koreksi finansial
    // Accurate: user WO biasa tetap melihat data dalam keadaan terkunci.
    const canCorrectInvoicedWorkOrder = !wo.invoiceId || hasPermission('invoice:edit');
    return hasPermission('wo:edit')
      && canCorrectInvoicedWorkOrder
      && Boolean(activeBranch)
      && currentBranchId !== 'ALL'
      && wo.branchId === currentBranchId
      && canAccessBranch;
  };

  const canDeleteWorkOrderInActiveBranch = (wo: WorkOrder) => {
    const activeBranch = data.branches.find(branch => branch.id === currentBranchId && branch.isActive);
    const assignedBranchIds = new Set([
      currentUser?.branchId,
      ...(currentUser?.branchIds || []),
    ].filter((branchId): branchId is string => Boolean(branchId && branchId !== 'ALL')));
    const canAccessBranch = Boolean(
      currentUser?.isOwner
      || hasPermission('all_branches')
      || assignedBranchIds.has(wo.branchId)
    );
    return Boolean(activeBranch)
      && currentBranchId !== 'ALL'
      && wo.branchId === currentBranchId
      && canAccessBranch;
  };

  const requireEditableWorkOrder = (wo: WorkOrder) => {
    if (canEditWorkOrderInActiveBranch(wo)) return true;
    showAccurateNotice(wo.invoiceId && !hasPermission('invoice:edit')
      ? 'WO sudah memiliki faktur. Koreksi WO berfaktur memerlukan hak Edit Faktur.'
      : 'Pilih cabang aktif yang sesuai dan pastikan Anda memiliki hak Edit WO.');
    return false;
  };

  useCloseActionMenusOnOutsideClick();

  const { financialTimeline, financialTimelineLoading } = useWorkOrderFinancialTimeline({ detailWO, editingWO, documentTab });

  const {
    table: workOrderTable, isColumnVisible, updateVisibleColumns, toggleColumn,
    orderedVisibleColumns: orderedVisibleWorkOrderColumns, showColumnPicker, setShowColumnPicker,
  } = useWorkOrderListColumns(currentUser?.id || currentUser?.username || 'default');

  const [formData, setFormData] = useState<WorkOrderEditorForm>({
    billingTreatment: 'normal' as BillingTreatment,
    date: localDateKey(),
    transactionTime: localTimeKey(),
    customerRefId: '',
    customerId: '',
    customerName: '',
    vehicleRefId: '',
    plateNumber: '',
    vehicleInfo: '',
    driverContactId: '',
    driverName: '',
    driverPhone: '',
    approvalContactId: '',
    billingContactId: '',
    description: '',
    complaintComment: '',
    quotationNote: '',
    diagnosisTemperature: undefined as number | undefined,
    diagnosisLp: undefined as number | undefined,
    diagnosisHp: undefined as number | undefined,
    finalTemperature: undefined as number | undefined,
    finalLp: undefined as number | undefined,
    finalHp: undefined as number | undefined,
    estimatedDurationMinutes: undefined as number | undefined,
    services: [] as WorkOrderService[],
    findings: '',
    notes: '',
    technicianId: currentUserIsTechnician ? currentUser?.id || '' : '',
    technicianName: currentUserIsTechnician ? currentUser?.name || '' : '',
    assistantTechnicianIds: [] as string[],
    assistantTechnicianNames: [] as string[],
    status: 'Register' as WorkOrder['status'],
  });
  const editorBaselineFingerprint = useRef('');
  // Tanggal/waktu tersimpan WO yang sedang diedit; tombol tanggal mundur yang dikunci lagi kembali ke sini.
  const woDateBaseline = useRef<BackdateValues | null>(null);
  const lockWoDate = () => {
    const { date, time } = lockedBackdateValues(woDateBaseline.current, { date: localDateKey(), time: localTimeKey() });
    setWoDateUnlocked(false);
    setFormData(current => ({ ...current, date, transactionTime: time }));
  };
  const woDateLockHint = editingWO ? 'Kunci dan kembalikan ke tanggal dan waktu tersimpan' : 'Kunci ke tanggal dan waktu sekarang';

  const openComplaintEditor = () => {
    setShowComplaintEditor(true);
  };

  const [showServiceForm, setShowServiceForm] = useState(true);
  const { serviceSearch, setServiceSearch, serviceSearchFocused, setServiceSearchFocused, isServiceSearching } = useWorkOrderServiceSearch();
  const [showQuickServices, setShowQuickServices] = useState(false);
  const quickServicesRef = useRef<HTMLDivElement | null>(null);
  useDismissOnOutside(showQuickServices, quickServicesRef, () => setShowQuickServices(false));
  const isLegacyFreeInspection = (item: typeof data.items[number]) => {
    const label = `${item.code} ${item.name} ${item.receiptDescription || ''}`.toUpperCase();
    return item.sellingPrice <= 0 && (/PENGECEKAN\s+GRATIS/.test(label) || /(^|\s)CEK[\s-]*AC($|\s)/.test(label));
  };
  // Item pengecekan gratis lama tetap tersimpan untuk histori, tetapi tidak lagi
  // ditawarkan pada transaksi baru.
  const selectedWorkOrderVehicle = data.vehicles.find(vehicle => vehicle.id === formData.vehicleRefId);
  const itemCompatibilityRank = (item: typeof data.items[number]) => {
    if (!selectedWorkOrderVehicle) return { score: 0, level: 'unknown' as const };
    return rankItemVehicleCompatibility({
      brandId: selectedWorkOrderVehicle.brandId,
      modelId: selectedWorkOrderVehicle.modelId,
      generationId: selectedWorkOrderVehicle.generationId,
      engineCc: selectedWorkOrderVehicle.engineCc,
      engineType: selectedWorkOrderVehicle.engineType,
      engineCode: selectedWorkOrderVehicle.engineCode,
      variant: selectedWorkOrderVehicle.variant,
      transmission: selectedWorkOrderVehicle.transmission,
      hvacType: selectedWorkOrderVehicle.hvacType,
      year: selectedWorkOrderVehicle.year,
    }, item.vehicleCompatibilities || []);
  };
  const compatibilityBadge = (item: typeof data.items[number]) => {
    if (!selectedWorkOrderVehicle || item.type === 'Jasa' || item.type === 'Group') return null;
    if ((item.vehicleCompatibilities || []).length === 0) return null;
    return compatibilityBadgeForRank(itemCompatibilityRank(item));
  };
  const availableServiceItems = data.items
    .filter((item) => item.isActive && !isLegacyFreeInspection(item))
    .sort((left, right) => compareCompatibilityRanks(itemCompatibilityRank(left), itemCompatibilityRank(right)) || left.name.localeCompare(right.name, 'id-ID'));
  const isPackageHeaderService = (service: WorkOrderService) => (
    service.name.startsWith('[PAKET]')
    || data.items.some(item => item.id === service.itemId && item.type === 'Group')
  );
  const isPackageMemberService = (service: WorkOrderService) => isPackageMemberLine(service);
  const masterItemForService = (service: WorkOrderService) => data.items.find(item => item.id === service.itemId);
  const serviceReceiptName = (service: WorkOrderService) => {
    const master = masterItemForService(service);
    const lineDescription = service.description?.trim() || '';
    if (lineDescription && !/^Isi dari paket:/i.test(lineDescription)) return cleanPackageLabel(lineDescription);
    return cleanPackageLabel(master?.receiptDescription?.trim() || master?.name?.trim() || service.name.replace(/^\s*-\s*/, '').trim());
  };
  const serviceBarcodeOrCode = (service: WorkOrderService) => {
    const master = masterItemForService(service);
    return master?.barcode?.trim() || service.code || master?.code || '-';
  };
  const serviceItemCode = (service: WorkOrderService) => service.code || masterItemForService(service)?.code || '-';
  const packageMembersAfterService = (services: WorkOrderService[], index: number) => packageMembersAfter(services, index);

  // Quick-add Item modal state
  const [showQuickAddItem, setShowQuickAddItem] = useState(false);
  const [quickItemForm, setQuickItemForm] = useState({
    name: '',
    type: 'Jasa' as 'Persediaan' | 'Jasa' | 'Non Persediaan',
    unit: 'JASA',
    sellingPrice: 0,
    categoryId: '',
  });

  const toggleQuickServices = () => {
    setShowQuickServices(previous => !previous);
  };

  const selectQuickService = (itemId: string) => {
    handleUseItem(itemId);
    setShowQuickServices(false);
  };

  const handleQuickAddItem = async () => {
    if (!customerVehicleReady) {
      showAccurateNotice('Pilih atau daftarkan pelanggan dan kendaraan sebelum menambahkan layanan.');
      return;
    }
    if (!quickItemForm.name) { showAccurateNotice('Nama barang/jasa harus diisi'); return; }

    // Nama barang/jasa wajib unik
    const nameUpper = quickItemForm.name.trim().toUpperCase();
    const dupName = data.items.find(i => i.name.trim().toUpperCase() === nameUpper);
    if (dupName) {
      showAccurateNotice(`Nama "${nameUpper}" sudah ada di master (kode ${dupName.code}).\nGunakan item tersebut dari daftar, atau beri nama lain.`);
      return;
    }

    if (!quickItemForm.categoryId) {
      const firstCat = data.itemCategories.find(c => c.isActive);
      if (!firstCat) { showAccurateNotice('Belum ada kategori barang. Buat kategori dulu di menu Barang & Jasa.'); return; }
      quickItemForm.categoryId = firstCat.id;
    }
    const category = data.itemCategories.find(c => c.id === quickItemForm.categoryId);
    const prefix = quickItemForm.type === 'Jasa' ? 'JSA' : quickItemForm.type === 'Non Persediaan' ? 'NP' : 'BRG';
    const count = data.items.filter(item => item.code.startsWith(prefix)).length + 1;
    const newCode = `${prefix}-${String(count).padStart(4, '0')}`;

    const newItem = {
      id: Date.now().toString(),
      code: newCode,
      name: formatItemName(quickItemForm.name, data.settings),
      categoryId: quickItemForm.categoryId,
      categoryName: category?.name || '-',
      type: quickItemForm.type,
      brand: '',
      unit: quickItemForm.unit,
      stock: 0,
      sellableStock: 0,
      purchasePrice: 0,
      sellingPrice: quickItemForm.sellingPrice,
      isActive: true,
      isQuickService: false,
      description: '',
      branchId: resolveBranchId(),
    };
    await addItem(newItem);

    const newService: WorkOrderService = {
      id: Date.now().toString() + '-svc',
      itemId: newItem.id,
      code: newItem.code,
      name: newItem.name,
      description: '',
      price: newItem.sellingPrice,
      qty: 1,
    };
    if (await persistServicesAfterAdd([...formData.services, newService])) {
      openServiceEditor(newService);
    }

    setQuickItemForm({ name: '', type: 'Jasa', unit: 'JASA', sellingPrice: 0, categoryId: '' });
    setShowQuickAddItem(false);
  };

  const selectedCustomer = data.customers.find((customer) => customer.id === formData.customerRefId) || null;
  const activeContactsById = useMemo(() => new Map(data.customerPeople.filter(person => person.isActive).map(person => [person.id, person])), [data.customerPeople]);
  const {
    selectedCustomerPeople, primaryContact, showQuickContact, setShowQuickContact, quickContact, setQuickContact,
    quickContactSaving, quickContactDeletingId, selectVisitContact, saveQuickContact, cancelQuickContact, deleteQuickContact,
  } = useWorkOrderQuickContact({
    customerRefId: formData.customerRefId,
    selectedCustomer,
    customerPeople: data.customerPeople,
    setFormData,
    showAccurateNotice,
    askAccurateConfirmation,
    refreshData,
  });
  const {
    workNoteDraft, setWorkNoteDraft, workNoteModalOpen, setWorkNoteModalOpen, workNoteEntries,
    isAddingWorkNote, workNoteError, setWorkNoteError, addWorkNote, resetWorkNotes,
  } = useWorkOrderWorkNotes({ editingWO, isDemoMode, noteAuthor: currentUser?.name || formData.technicianName || 'Teknisi' });
  const customerVehicleReady = Boolean(formData.customerRefId && formData.vehicleRefId);
  const customerVehicleLocked = Boolean(isAutoRegistering || (editingWO && !customerVehicleCorrectionUnlocked));
  const infoBranchId = editingWO?.branchId || resolveBranchId();
  const eligibleTechnicians = data.users
    .filter(user => user.isActive && !user.isOwner && isTechnicianIdentity(user.roleId, user.roleName)
      && (user.branchIds?.includes(infoBranchId) || user.branchId === infoBranchId))
    .sort((left, right) => left.name.localeCompare(right.name, 'id-ID'));
  const assignedAssistantTechnicians = formData.assistantTechnicianIds.map((id, index) => ({
    id,
    name: eligibleTechnicians.find(user => user.id === id)?.name || formData.assistantTechnicianNames[index] || id,
  }));
  const infoPanelInvoiceLocked = Boolean(
    (editingWO?.invoiceId
      || (editingWO && financialTimeline.woId === editingWO.id && financialTimeline.invoice))
    && !hasPermission('invoice:edit'),
  );
  // Mode lihat mengikuti cabang aktif secara langsung: WO yang dibuka saat
  // "Semua Cabang" otomatis terbuka kuncinya setelah cabang yang sesuai dipilih.
  const workOrderViewOnly = explicitWorkOrderViewOnly
    || Boolean(editingWO && !canEditWorkOrderInActiveBranch(editingWO));
  const infoPanelLocked = workOrderViewOnly || infoPanelInvoiceLocked;

  const handleCustomerSelect = (customerRefId: string) => {
    const customer = data.customers.find((item) => item.id === customerRefId);
    if (!customer) {
      setFormData((prev) => ({
        ...prev,
        customerRefId: '',
        customerId: '',
        customerName: '',
        vehicleRefId: '',
        plateNumber: '',
        vehicleInfo: '',
        driverContactId: '', driverName: '', driverPhone: '', approvalContactId: '', billingContactId: '',
      }));
      return;
    }

    setFormData((prev) => ({
      ...prev,
      customerRefId: customer.id,
      customerId: customer.customerCode,
      customerName: customer.name,
      vehicleRefId: '',
      plateNumber: '',
      vehicleInfo: '',
      driverContactId: '', driverName: '', driverPhone: '',
      approvalContactId: customer.primaryContactId || '',
      billingContactId: customer.billingContactId || customer.primaryContactId || '',
    }));
  };

  // Refresh API setelah simpan berjalan asinkron. Gunakan objek hasil simpan
  // supaya pelanggan baru langsung terpilih tanpa menutup alur WO di HP.
  const handleNewCustomerCreated = (customer: Customer) => {
    setFormData((prev) => ({
      ...prev,
      customerRefId: customer.id,
      customerId: customer.customerCode,
      customerName: customer.name,
      vehicleRefId: '',
      plateNumber: '',
      vehicleInfo: '',
      driverContactId: '', driverName: '', driverPhone: '',
      approvalContactId: customer.primaryContactId || '',
      billingContactId: customer.billingContactId || customer.primaryContactId || '',
    }));
  };

  const handleVehicleSelect = (vehicleId: string) => {
    const vehicle = data.vehicles.find((item) => item.id === vehicleId);
    if (!vehicle) return;

    const driver = data.customerPeople.find(person => person.customerId === vehicle.customerRefId && person.isActive && person.vehicleAssignments.some(assignment => assignment.vehicleId === vehicle.id && assignment.role === 'Supir'));
    setFormData((prev) => ({
      ...prev,
      vehicleRefId: vehicle.id,
      plateNumber: vehicle.plateNumber,
      vehicleInfo: `${vehicle.brand} ${vehicle.model}${vehicle.year ? ` ${vehicle.year}` : ''} - ${vehicle.color}`,
      driverContactId: driver?.id || '',
      driverName: driver?.name || '',
      driverPhone: driver?.phone || '',
    }));
  };

  // Pilih kendaraan baru dari objek yang baru disimpan. Daftar kendaraan pada
  // render lama belum tentu sudah berisi ID tersebut ketika callback dijalankan.
  const handleNewVehicleCreated = (vehicle: Vehicle) => {
    setFormData((prev) => ({
      ...prev,
      vehicleRefId: vehicle.id,
      plateNumber: vehicle.plateNumber,
      vehicleInfo: `${vehicle.brand} ${vehicle.model}${vehicle.year ? ` ${vehicle.year}` : ''} - ${vehicle.color}`,
      driverContactId: '', driverName: '', driverPhone: '',
    }));
  };

  const selectedBranchId = currentBranchId === 'ALL'
    ? (currentUser?.branchId || resolveBranchId())
    : currentBranchId;
  const selectedBranch = data.branches.find(branch => branch.id === selectedBranchId);
  const selectedBranchLabel = selectedBranch?.name.replace('CABANG ', '') || 'Cabang Aktif';
  const todayDate = localDateKey(attentionNow);
  const workOrderListFilters = useWorkOrderListFilters(todayDate);
  // Setter dipakai efek tautan dashboard dan reset filter di halaman ini.
  const {
    searchTerm, setSearchTerm,
    filterStatus, setFilterStatus,
    filterAttention, setFilterAttention,
    setPeriodFilter, setDateFrom, setDateTo,
    periodRange,
  } = workOrderListFilters;
  // Dipakai oleh memo sortir di bawah. Harus diinisialisasi sebelum useMemo
  // dijalankan, terutama ketika konfigurasi sort tersimpan di browser.
  const statusLabel = workOrderStatusLabel;

  const isAllBranchDropdown = currentBranchId === 'ALL';

  // API sudah membatasi work order sesuai cabang yang boleh diakses pengguna.
  // Saat header memilih "Semua Cabang", jangan menyaring lagi melalui master
  // cabang aktif: riwayat WO dari cabang nonaktif atau master cabang yang belum
  // tersinkron dapat ikut hilang walaupun datanya sudah dikirim oleh server.
  const branchScopedWorkOrders = useMemo(
    () => isAllBranchDropdown
      ? data.workOrders
      : data.workOrders.filter(workOrder => workOrder.branchId === selectedBranchId),
    [data.workOrders, isAllBranchDropdown, selectedBranchId],
  );

  const attentionItems = useMemo(() => buildWorkOrderAttentionItems(
    branchScopedWorkOrders,
    data.invoices,
    todayDate,
    attentionNow,
  ), [branchScopedWorkOrders, data.invoices, todayDate, attentionNow]);
  const attentionByWorkOrderId = useMemo(
    () => new Map(attentionItems.map(item => [item.workOrder.id, item])),
    [attentionItems],
  );

  const customersById = useMemo(() => {
    const map = new Map<string, Customer>();
    for (const customer of data.customers) if (!map.has(customer.id)) map.set(customer.id, customer);
    return map;
  }, [data.customers]);
  const filteredWOs = useMemo(() => filterWorkOrderList(branchScopedWorkOrders, {
    range: periodRange, searchTerm, status: filterStatus, attention: filterAttention,
  }, {
    customersById, contactsById: activeContactsById, attentionByWorkOrderId,
  }), [branchScopedWorkOrders, customersById, activeContactsById, searchTerm, filterStatus, filterAttention, attentionByWorkOrderId, periodRange]);

  const desktopWOs = useMemo(
    () => sortWorkOrderRows(filteredWOs, workOrderTable.sort, attentionByWorkOrderId, statusLabel),
    [filteredWOs, workOrderTable.sort, attentionByWorkOrderId],
  );

  const resetWorkOrderFilters = () => {
    setFilterStatus('');
    setFilterAttention('all');
    setSearchTerm('');
    setPeriodFilter('all');
    setDateFrom('');
    setDateTo('');
    setSearchParams(params => {
      const next = new URLSearchParams(params);
      next.delete('date');
      next.delete('attention');
      next.delete('status');
      next.delete('from');
      next.delete('to');
      next.delete('attentionKind');
      return next;
    }, { replace: true });
  };

  const totalServices = lineTotal(formData.services);
  const printWorkOrder = (wo: Pick<WorkOrder, 'date' | 'branchId' | 'customerRefId' | 'customerName' | 'plateNumber' | 'vehicleInfo' | 'services' | 'description' | 'total'>
    & Partial<Pick<WorkOrder, 'id' | 'woNumber' | 'invoiceId' | 'invoiceNumber' | 'quotationNote' | 'createdByName'>>, documentTitle: 'Order Kerja' | 'Estimasi' = 'Order Kerja') => {
    const customer = data.customers.find(item => item.id === wo.customerRefId);
    const pic = customer?.primaryContactId ? activeContactsById.get(customer.primaryContactId) : undefined;
    const invoice = wo.id && hasPermission('invoice:view') ? data.invoices.find(item =>
      item.branchId === wo.branchId && (item.woId === wo.id || item.id === wo.invoiceId || item.invoiceNumber === wo.invoiceNumber)
    ) : undefined;
    const lines = wo.services.flatMap((service, index) => isPackageMemberService(service) ? [] : [{
      name: serviceReceiptName(service), qty: service.qty, price: service.price,
      members: packageMembersAfterService(wo.services, index).map(member => ({ name: serviceReceiptName(member), qty: member.qty })),
    }]);
    printSalesDocument({
      documentTitle, number: wo.woNumber || '', date: formatBusinessDate(wo.date),
      company: data.settings.company, branch: data.branches.find(branch => branch.id === wo.branchId),
      customer: customer?.name || wo.customerName, customerCompany: customer?.companyName, customerAccountType: customer?.accountType,
      customerContact: pic?.name, customerContactPhone: pic?.phone,
      vehicle: [wo.plateNumber, wo.vehicleInfo].filter(Boolean).join(' · '), workOrder: wo.woNumber,
      receipt: invoice?.manualReceiptNumber, complaint: wo.description, createdByName: wo.createdByName || currentUser?.name, quotationNote: wo.quotationNote, lines,
      subtotal: wo.total, discount: 0, total: wo.total, payment: invoice?.payment ?? null,
      remainingBalance: invoice ? invoice.total - invoice.payment : undefined, status: invoice ? invoiceStatusLabel(invoice) : '',
    }, 'a4');
  };
  const printEditorWorkOrder = () => {
    setOpenActionRailMenu('');
    printWorkOrder({ ...editingWO, ...formData, branchId: infoBranchId, total: totalServices });
  };
  const printEditorQuotation = () => {
    setOpenActionRailMenu('');
    printWorkOrder({ ...editingWO, ...formData, branchId: infoBranchId, total: totalServices }, 'Estimasi');
  };
  const canDeleteEditingWorkOrder = Boolean(
    canShowAdminRowActions
    && hasPermission('wo:delete')
    && editingWO
    && canDeleteWorkOrderInActiveBranch(editingWO)
    && !editingWO.invoiceId
    && isDeletableWorkOrderStatus(editingWO.status)
  );
  const serviceEditorReadOnly = Boolean(
    workOrderViewOnly
    || (editingWO && !canEditWorkOrderInActiveBranch(editingWO))
  );
  const resetForm = () => {
    const nextFormData = {
      billingTreatment: 'normal',
      date: localDateKey(),
      transactionTime: localTimeKey(),
      customerRefId: '',
      customerId: '',
      customerName: '',
      vehicleRefId: '',
      plateNumber: '',
      vehicleInfo: '',
      driverContactId: '', driverName: '', driverPhone: '', approvalContactId: '', billingContactId: '',
      description: '',
      complaintComment: '',
      quotationNote: '',
      diagnosisTemperature: undefined,
      diagnosisLp: undefined,
      diagnosisHp: undefined,
      finalTemperature: undefined,
      finalLp: undefined,
      finalHp: undefined,
      estimatedDurationMinutes: undefined,
      services: [],
      findings: '',
      notes: '',
      technicianId: currentUserIsTechnician ? currentUser?.id || '' : '',
      technicianName: currentUserIsTechnician ? currentUser?.name || '' : '',
      assistantTechnicianIds: [],
      assistantTechnicianNames: [],
      status: 'Register',
    } satisfies typeof formData;
    setFormData(nextFormData);
    editorBaselineFingerprint.current = workOrderEditorFingerprint(nextFormData);
    setShowServiceForm(true);
    setServiceSearch('');
    setEditingWO(null);
    setWorkOrderViewOnly(false);
    setIsAutoRegisteredDraft(false);
    setIsAutoRegistering(false);
    autoRegisteringRef.current = false;
    setWoDateUnlocked(false);
    woDateBaseline.current = null;
    setWoBackdateReason('');
    resetCustomerVehicleCorrection();
    setDocumentTab(DEFAULT_WORK_ORDER_DOCUMENT_TAB);
    setInfoMobilePane('notes');
    setSelectedServiceId('');
    setServiceEditor(null);
  };

  const handleOpenModal = (wo?: WorkOrder, servicesOnly = false, viewOnly = false) => {
    setShowQuickServices(false);
    setDocumentTab(DEFAULT_WORK_ORDER_DOCUMENT_TAB);
    setInfoMobilePane('notes');
    setMobileProcessMenuOpen(false);
    const editAllowed = !wo || canEditWorkOrderInActiveBranch(wo);
    const effectiveViewOnly = Boolean(wo && viewOnly);
    if (wo && !viewOnly && !editAllowed) {
      showAccurateNotice('WO dibuka dalam mode lihat. Pilih cabang aktif yang sesuai dan pastikan Anda memiliki hak Edit WO untuk mengubah data.');
    }
    setDetailWO(null);
    setWorkOrderViewOnly(effectiveViewOnly);
    setDiagnosisMode(false);
    setServiceEditMode(Boolean(wo && servicesOnly && !effectiveViewOnly));
    setIsAutoRegisteredDraft(false);
    if (wo) {
      setEditingWO(wo);
      resetWorkNotes(wo);
      const matchedVehicle = data.vehicles.find(v => v.id === wo.vehicleRefId)
        || data.vehicles.find(v => v.plateNumber === wo.plateNumber && v.customerName === wo.customerName);
      const nextFormData = {
        billingTreatment: wo.billingTreatment || 'normal',
        date: wo.date,
        transactionTime: wo.transactionTime?.slice(0, 5) || (wo.createdAt ? localTimeKey(new Date(wo.createdAt.replace(' ', 'T'))) : localTimeKey()),
        customerRefId: wo.customerRefId || '',
        customerId: wo.customerId,
        customerName: wo.customerName,
        vehicleRefId: matchedVehicle?.id || '',
        plateNumber: wo.plateNumber,
        vehicleInfo: wo.vehicleInfo,
        driverContactId: wo.driverContactId || '',
        driverName: wo.driverName || '',
        driverPhone: wo.driverPhone || '',
        approvalContactId: wo.approvalContactId || '',
        billingContactId: wo.billingContactId || '',
        description: wo.description || '',
        complaintComment: wo.complaintComment || '',
        quotationNote: wo.quotationNote || '',
        diagnosisTemperature: wo.diagnosisTemperature,
        diagnosisLp: wo.diagnosisLp,
        diagnosisHp: wo.diagnosisHp,
        finalTemperature: wo.finalTemperature,
        finalLp: wo.finalLp,
        finalHp: wo.finalHp,
        estimatedDurationMinutes: wo.estimatedDurationMinutes,
        services: wo.services,
        findings: wo.findings || '',
        notes: wo.notes || '',
        technicianId: wo.technicianId || (currentUserIsTechnician ? currentUser?.id || '' : ''),
        technicianName: wo.technicianName || (currentUserIsTechnician ? currentUser?.name || '' : ''),
        assistantTechnicianIds: wo.assistantTechnicianIds || [],
        assistantTechnicianNames: wo.assistantTechnicianNames || [],
        status: wo.status,
      } satisfies typeof formData;
      setFormData(nextFormData);
      editorBaselineFingerprint.current = workOrderEditorFingerprint(nextFormData);
      // WO lama dibuka terkunci; tombol buka tetap tersedia bagi yang punya hak tanggal mundur.
      setWoDateUnlocked(false);
      woDateBaseline.current = { date: nextFormData.date, time: nextFormData.transactionTime };
      setWoBackdateReason(wo.backdateReason || '');
    } else {
      resetWorkNotes(null);
      resetForm();
    }
    setShowModal(true);
  };

  const handleOpenDiagnosis = (wo: WorkOrder) => {
    if (!requireEditableWorkOrder(wo)) return;
    handleOpenModal(wo);
    setDiagnosisMode(true);
    setServiceEditMode(false);
  };

  // Form Data Baru adalah standar tunggal tampilan WO. Membuka maupun mengedit
  // WO dari cabang aktif selalu memakai kanvas yang sama; status transaksi tetap
  // menentukan field dan aksi mana yang dikunci.
  const openWorkOrderStandard = (wo: WorkOrder) => {
    // Kunci cabang/izin dihitung ulang di workOrderViewOnly, bukan dibekukan saat dibuka.
    handleOpenModal(wo, true, false);
  };

  const requestedNewWO = searchParams.get('new');
  const requestedEditWO = searchParams.get('edit');
  const requestedViewWO = searchParams.get('view');

  useEffect(() => {
    const requestedDate = searchParams.get('date');
    const requestedFrom = searchParams.get('from');
    const requestedTo = searchParams.get('to');
    const requestedStatus = searchParams.get('status');
    const requestedAttention = searchParams.get('attentionKind');
    const attentionKind = requestedAttention && Object.prototype.hasOwnProperty.call(WORK_ORDER_ATTENTION_LABELS, requestedAttention)
      ? requestedAttention as WorkOrderAttentionKind : '';
    const allAttention = searchParams.get('attention') === '1';
    const fromDashboard = searchParams.get('source') === 'dashboard';
    const validDate = (value: string | null) => value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
    const date = validDate(requestedDate);
    const from = validDate(requestedFrom);
    const to = validDate(requestedTo);
    const status = requestedStatus && ['Register', 'Proses', 'Selesai', 'Closed', 'active', 'inactive'].includes(requestedStatus) ? requestedStatus : '';
    if (!fromDashboard && !date && !from && !to && !status && !attentionKind && !allAttention) return;
    setSearchTerm('');
    setFilterStatus(status);
    setFilterAttention(attentionKind || (allAttention ? 'attention' : 'all'));
    setPeriodFilter(from || to || date ? 'custom' : 'all');
    setDateFrom(from || (to ? '' : date));
    setDateTo(to || (from ? '' : date));
    if (attentionKind || allAttention) setDetailWO(null);
    setSearchParams(params => {
      const next = new URLSearchParams(params);
      ['date', 'from', 'to', 'status', 'attention', 'attentionKind'].forEach(key => next.delete(key));
      if (fromDashboard) next.delete('source');
      return next;
    }, { replace: true });
  }, [searchParams, setSearchParams]);

  // Aksi dari WO Timeline selalu membawa ID WO agar baris yang dipilih itulah
  // yang dibuka. WO yang sudah difakturkan hanya boleh dilihat (read-only).
  useEffect(() => {
    if (!requestedNewWO && !requestedEditWO && !requestedViewWO) return;
    if ((requestedEditWO || requestedViewWO) && isLoading && data.workOrders.length === 0) return;

    if (requestedNewWO === '1') {
      setSearchParams({}, { replace: true });
      if (!hasPermission('wo:create')) {
        showAccurateNotice('Anda tidak memiliki hak membuat WO.');
        return;
      }
      if (currentBranchId === 'ALL') {
        showAccurateNotice('Pilih cabang aktif terlebih dahulu sebelum membuat WO baru.');
        return;
      }
      handleOpenModal();
      return;
    }

    const targetId = requestedEditWO || requestedViewWO || '';
    const targetWO = data.workOrders.find(wo => wo.id === targetId);
    setSearchParams({}, { replace: true });
    if (!targetWO) {
      showAccurateNotice('WO yang dipilih tidak ditemukan atau tidak dapat diakses.');
      return;
    }

    const lockedByInvoice = Boolean(targetWO.invoiceId);
    const sameBranch = targetWO.branchId === resolveBranchId();
    if (!sameBranch || !hasPermission('wo:edit')) {
      handleOpenModal(targetWO, true, true);
      if (lockedByInvoice && requestedEditWO) {
        showAccurateNotice(`WO ${targetWO.woNumber} sudah memiliki faktur dan dibuka dalam mode lihat.`);
      }
      return;
    }

    handleOpenModal(targetWO, true, Boolean(requestedViewWO));
    if (lockedByInvoice && requestedEditWO) {
      showAccurateNotice(`WO ${targetWO.woNumber} sudah memiliki faktur. Tampilan mengikuti form WO, tetapi transaksi tetap terkunci.`);
    }
  }, [requestedNewWO, requestedEditWO, requestedViewWO, isLoading, data.workOrders]);

  const handleCloseModal = () => {
    setMobileProcessMenuOpen(false);
    setShowModal(false);
    setWorkOrderViewOnly(false);
    setDiagnosisMode(false);
    setServiceEditMode(false);
    resetForm();
  };

  const hasUnsavedEditorChanges = () => {
    if (!editingWO) {
      return Boolean(
        formData.customerRefId || formData.vehicleRefId || formData.description ||
        formData.complaintComment || formData.notes || formData.findings || formData.quotationNote ||
        formData.technicianId || formData.assistantTechnicianIds.length > 0 ||
        formData.services.length > 0
      );
    }
    return workOrderEditorFingerprint(formData) !== editorBaselineFingerprint.current
      || (woBackdateReason.trim() || '') !== (editingWO.backdateReason?.trim() || '')
      || (customerVehicleCorrectionReason.trim() || '') !== (editingWO.correctionReason?.trim() || '');
  };

  const requestCloseEditor = async (): Promise<boolean> => {
    const hasUnsavedChanges = hasUnsavedEditorChanges();
    if (hasUnsavedChanges && !await askAccurateConfirmation({
      title: editingWO ? `Tutup ${editingWO.woNumber}` : 'Tutup Data Baru',
      message: editingWO
        ? 'Perubahan yang belum disimpan akan hilang. Tutup Order Kerja sekarang?'
        : 'Data yang belum disimpan akan hilang. Tutup Data Baru sekarang?',
      confirmLabel: 'Tutup',
      cancelLabel: 'Batal',
    })) return false;
    handleCloseModal();
    return true;
  };

  // Navigasi modul dari Layout juga harus melewati pemeriksaan draft yang sama.
  // Dengan demikian klik tab/menu saat editor kehilangan fokus tidak membuang
  // perubahan secara diam-diam, sedangkan data yang sudah tersimpan langsung tutup.
  const editorHasUnsavedChanges = showModal && hasUnsavedEditorChanges();
  useUnsavedEditorGuard({
    active: showModal,
    dirty: editorHasUnsavedChanges,
    requestClose: requestCloseEditor,
    keepsDraftOnNavigate: true,
  });

  const handleRemoveService = (id: string) => {
    setSelectedServiceId(current => current === id ? '' : current);
    setFormData(prev => {
      const targetIndex = prev.services.findIndex(service => service.id === id);
      if (targetIndex < 0) return prev;
      const target = prev.services[targetIndex];
      if (!isPackageHeaderService(target)) {
        return { ...prev, services: prev.services.filter(service => service.id !== id) };
      }
      let endIndex = targetIndex + 1;
      while (endIndex < prev.services.length && isPackageMemberService(prev.services[endIndex])) endIndex += 1;
      return { ...prev, services: prev.services.filter((_, index) => index < targetIndex || index >= endIndex) };
    });
  };

  const handleUpdateService = (id: string, field: 'price' | 'qty' | 'description', value: number | string) => {
    setFormData(prev => {
      const targetIndex = prev.services.findIndex(service => service.id === id);
      if (targetIndex < 0) return prev;
      const target = prev.services[targetIndex];
      const nextValue = field === 'qty' ? Math.max(1, Math.round(Number(value) || 1)) : field === 'price' && isGoodwill(prev) ? 0 : value;
      const oldPackageQty = Math.max(1, Number(target.qty) || 1);
      const services = prev.services.map((service, index) => {
        if (index === targetIndex) return { ...service, [field]: nextValue };
        if (field !== 'qty' || !isPackageHeaderService(target) || index <= targetIndex) return service;
        let belongsToPackage = true;
        for (let cursor = targetIndex + 1; cursor <= index; cursor += 1) {
          if (!isPackageMemberService(prev.services[cursor])) {
            belongsToPackage = false;
            break;
          }
        }
        if (!belongsToPackage) return service;
        return { ...service, qty: Math.max(1, Math.round(service.qty * Number(nextValue) / oldPackageQty)) };
      });
      return { ...prev, services };
    });
  };

  const openServiceEditor = (service: WorkOrderService) => {
    if (isPackageMemberService(service)) return;
    setSelectedServiceId(service.id);
    setServiceEditorTab('details');
    setServiceEditor({
      id: service.id,
      qty: String(Math.max(1, Number(service.qty) || 1)),
      price: String(isGoodwill(formData) ? 0 : Math.max(0, Number(service.price) || 0)),
      description: service.description || '',
    });
  };

  const closeServiceEditor = () => {
    setServiceEditor(null);
    setServiceEditorTab('details');
    setSelectedServiceId('');
  };

  const saveServiceEditor = () => {
    if (!serviceEditor) return;
    handleUpdateService(serviceEditor.id, 'qty', Math.max(1, Math.round(Number(serviceEditor.qty) || 1)));
    handleUpdateService(serviceEditor.id, 'price', Math.max(0, Number(serviceEditor.price) || 0));
    handleUpdateService(serviceEditor.id, 'description', serviceEditor.description.trim());
    closeServiceEditor();
  };

  const removeServiceFromEditor = () => {
    if (!serviceEditor) return;
    handleRemoveService(serviceEditor.id);
    closeServiceEditor();
  };

  const getDuplicateServices = (itemId: string) => {
    const item = data.items.find((entry) => entry.id === itemId);
    if (!item) return [];

    // Paket hanya dianggap duplikat jika header paket yang sama sudah dipilih.
    // Komponen yang kebetulan dipakai paket lain tidak boleh menyalakan semua paket.
    const candidateIds = [item.id];

    return formData.services.filter(service => service.itemId && candidateIds.includes(service.itemId));
  };

  const isItemAdded = (itemId: string) => getDuplicateServices(itemId).length > 0;

  const persistServicesAfterAdd = async (nextServices: WorkOrderService[]) => {
    if (!customerVehicleReady) {
      showAccurateNotice('Pilih atau daftarkan pelanggan dan kendaraan sebelum menambahkan layanan.');
      return false;
    }
    if (!editingWO) {
      showAccurateNotice('Register WO terlebih dahulu sebelum menambahkan layanan.');
      return false;
    }
    if (!requireEditableWorkOrder(editingWO)) return false;
    if (autoRegisteringRef.current) return false;
    setFormData(previous => ({ ...previous, services: isGoodwill(previous) ? nextServices.map(service => ({ ...service, price: 0 })) : nextServices }));
    return true;
  };

  // Pilih item/favorit langsung membuka modal rincian seperti Accurate.
  const handleUseItem = async (itemId: string) => {
    if (!editingWO) {
      showAccurateNotice('Register WO terlebih dahulu sebelum menambahkan layanan.');
      return;
    }
    const item = data.items.find((entry) => entry.id === itemId);
    if (!item) return;

    const duplicates = getDuplicateServices(itemId);
    if (duplicates.length > 0) {
      const names = [...new Set(duplicates.map(service => service.name.replace(/^\s*-\s*/, '')))];
      showAccurateNotice(`Tidak ditambahkan karena sudah ada di WO:\n• ${names.join('\n• ')}`);
      return;
    }

    // Group ditampilkan sebagai header harga paket + komponen harga 0.
    if (item.type === 'Group' && item.groupMembers && item.groupMembers.length > 0) {
      const stamp = Date.now();
      const groupHeader: WorkOrderService = {
        id: `head-${stamp}`,
        itemId: item.id,
        code: item.code,
        name: `[PAKET] ${cleanPackageLabel(item.name)}`,
        description: item.receiptDescription || item.name,
        price: item.sellingPrice,
        qty: 1,
      };

      const memberLines: WorkOrderService[] = item.groupMembers.map((member, index) => ({
        id: `mem-${stamp}-${index}`,
        itemId: member.itemId,
        code: member.itemCode,
        name: `   - ${member.itemName}`,
        description: `Isi dari paket: ${item.name}`,
        price: 0,
        qty: member.qty,
      }));

      if (await persistServicesAfterAdd([...formData.services, groupHeader, ...memberLines])) {
        openServiceEditor(groupHeader);
      }
      return;
    }

    const service: WorkOrderService = {
      id: `svc-${Date.now()}-${item.id}`,
      itemId: item.id,
      code: item.code,
      name: item.name,
      description: item.receiptDescription || item.name,
      price: item.sellingPrice,
      qty: 1,
    };

    if (await persistServicesAfterAdd([...formData.services, service])) {
      openServiceEditor(service);
    }
  };

  const handleSubmit = async (e?: React.FormEvent<HTMLFormElement>) => {
    e?.preventDefault();
    // Pengaman untuk komponen tambah pelanggan/kendaraan yang berada di dalam
    // form WO. Submit dari kontrol anak tidak boleh menutup/menyimpan form induk.
    if (e && e.target !== e.currentTarget) return;
    const shouldCreateInvoice = diagnosisMode && diagnosisSubmitAction.current === 'invoice';
    const shouldMarkLostSales = diagnosisSubmitAction.current === 'lost';
    const shouldProcessNew = !editingWO && diagnosisSubmitAction.current === 'process';
    const shouldProcessEditing = Boolean(editingWO && editingWO.status === 'Register' && diagnosisSubmitAction.current === 'process');
    const keepEditorOpenAfterStatusChange = shouldProcessEditing || shouldMarkLostSales;
    diagnosisSubmitAction.current = 'save';

    if (workOrderViewOnly) {
      showAccurateNotice(`WO ${editingWO?.woNumber || ''} dibuka dalam mode lihat dan tidak dapat diubah.`);
      return;
    }

    if (editingWO?.invoiceId && !hasPermission('invoice:edit')) {
      showAccurateNotice(`WO ${editingWO.woNumber} sudah difakturkan. Koreksi memerlukan hak Edit Faktur.`);
      return;
    }
    if (editingWO && !requireEditableWorkOrder(editingWO)) return;
    if (!editingWO && autoRegisteringRef.current) return;

    // Validasi wajib ditampilkan sekaligus seperti dialog pemrosesan Accurate.
    const issues: string[] = [];
    if (!editingWO && currentBranchId === 'ALL') issues.push('Cabang aktif harus dipilih');
    if (!formData.customerRefId) issues.push('Pelanggan harus diisi');
    if (!formData.vehicleRefId) issues.push('Kendaraan harus diisi');
    if (!formData.description.trim()) issues.push('Keluhan pelanggan harus diisi');
    if ((diagnosisMode || serviceEditMode || shouldProcessNew || shouldProcessEditing) && formData.services.length === 0) issues.push('Rincian Barang / Jasa harus diisi');
    const requiresBillingTotal = diagnosisMode || serviceEditMode || shouldProcessNew || shouldProcessEditing || formData.status === 'Proses' || formData.status === 'Selesai' || isGoodwill(formData);
    if (requiresBillingTotal && formData.services.length > 0 && !validBillingTotal(totalServices, formData.billingTreatment)) issues.push(isGoodwill(formData) ? 'Harga Gratis / Goodwill harus Rp0' : 'Total Rp0: pilih Gratis / Goodwill atau isi harga untuk transaksi Normal');
    if ((shouldProcessNew || shouldProcessEditing || shouldCreateInvoice) && !formData.technicianId) issues.push('Teknisi harus dipilih pada tab Info lainnya');
    const startsWorkFromEditor = shouldProcessNew || shouldProcessEditing || (shouldCreateInvoice && editingWO?.status === 'Register');
    if (startsWorkFromEditor && (!Number.isInteger(formData.estimatedDurationMinutes) || Number(formData.estimatedDurationMinutes) < 15 || Number(formData.estimatedDurationMinutes) > 1440)) {
      issues.push('Estimasi pekerjaan wajib diisi antara 15 menit sampai 24 jam');
    }
    const diagnosisMeasurements = [formData.diagnosisTemperature, formData.diagnosisLp, formData.diagnosisHp];
    const hasAnyMeasurement = diagnosisMeasurements.some(value => value !== undefined && value !== null);
    const hasCompleteMeasurements = diagnosisMeasurements
      .every(value => value !== undefined && value !== null && Number.isFinite(Number(value)));
    if (diagnosisMode && hasAnyMeasurement && !hasCompleteMeasurements) issues.push('Suhu, LP, dan HP harus diisi lengkap');
    if (shouldCreateInvoice) {
      const hasCompletionNote = Boolean(formData.findings.trim());
      if (!hasCompleteMeasurements && !hasCompletionNote) issues.push('Hasil pengukuran atau Hasil Kerja pada tab Info lainnya harus diisi');
    }
    if (issues.length > 0) {
      if ((shouldProcessNew || shouldProcessEditing || shouldCreateInvoice) && !formData.technicianId) {
        setDocumentTab('info');
      }
      setSuccessMsg('');
      setProcessingIssues(issues);
      return;
    }

    // Aturan: satu mobil hanya boleh punya satu WO aktif dalam satu waktu.
    if (!editingWO) {
      const active = findActiveWoByPlate(formData.plateNumber);
      if (active) {
        setActiveWoConflict(active);
        return;
      }
    }

    const today = localDateKey();
    const transactionDateChanged = editingWO ? formData.date !== editingWO.date : true;
    const transactionTimeChanged = editingWO
      ? formData.transactionTime !== (editingWO.transactionTime?.slice(0, 5) || formData.transactionTime)
      : false;
    if (formData.date > today) {
      showAccurateNotice('Tanggal WO tidak boleh melewati hari ini.');
      return;
    }
    if (`${formData.date}T${formData.transactionTime}` > `${today}T${localTimeKey()}`) {
      showAccurateNotice('Tanggal dan waktu WO tidak boleh melewati waktu sekarang.');
      return;
    }
    // Mengubah harga/layanan pada WO lama bukan transaksi tanggal mundur baru.
    // Izin dan alasan hanya diminta ketika tanggal benar-benar diubah, atau saat membuat WO baru.
    if (transactionDateChanged && formData.date < today && !hasPermission('wo:backdate')) {
      showAccurateNotice('Anda tidak memiliki hak akses tanggal mundur.');
      return;
    }
    if (transactionTimeChanged && !hasPermission('wo:backdate')) {
      showAccurateNotice('Anda tidak memiliki hak mengubah waktu WO.');
      return;
    }
    if (transactionDateChanged && data.settings.security.requireBackdateReason !== false && formData.date < today && !woBackdateReason.trim()) {
      showAccurateNotice('Alasan tanggal mundur wajib diisi.');
      return;
    }
    const targetBranch = resolveBranchId();
    const woNumber = generateDocumentNumber('workOrder', targetBranch, new Date(`${formData.date}T12:00:00`));

    if (shouldCreateInvoice && !await askAccurateConfirmation({
      title: 'Selesaikan dan Buat Faktur',
      message: 'Tandai pekerjaan selesai dan buka Faktur/Pembayaran sekarang?',
      confirmLabel: 'Lanjutkan',
      cancelLabel: 'Batal',
    })) {
      return;
    }

    if (!editingWO) {
      autoRegisteringRef.current = true;
      setIsAutoRegistering(true);
    }
    try {
      if (editingWO) {
        const savedWorkOrder: WorkOrder = {
          ...editingWO,
          ...formData,
          correctionReason: customerVehicleCorrectionReason.trim() || undefined,
          backdateReason: woBackdateReason.trim() || undefined,
          total: totalServices,
          estimateTotal: diagnosisMode || editingWO.status === 'Register'
            ? totalServices
            : editingWO.estimateTotal,
        };
        let finalWorkOrder = savedWorkOrder;
        if (shouldProcessEditing) {
          finalWorkOrder = {
            ...savedWorkOrder,
            status: 'Proses',
            statusLog: [
              ...(editingWO.statusLog || []),
              {
                from: editingWO.status,
                to: 'Proses',
                at: new Date().toISOString(),
                byUserId: currentUser?.id || '-',
                byUserName: currentUser?.name || 'System',
                reason: 'Estimasi disetujui dan pekerjaan mulai dikerjakan.',
              },
            ],
          };
        }
        if (shouldMarkLostSales) {
          const reason = lostSalesReason.current.trim();
          if (!reason) throw new Error('Alasan Lost Sales wajib diisi.');
          finalWorkOrder = {
            ...savedWorkOrder,
            status: 'Closed',
            cancelReason: reason,
            statusLog: [
              ...(editingWO.statusLog || []),
              {
                from: editingWO.status,
                to: 'Closed',
                at: new Date().toISOString(),
                byUserId: currentUser?.id || '-',
                byUserName: currentUser?.name || 'System',
                reason,
              },
            ],
          };
        }
        if (shouldCreateInvoice) {
          const actor = {
            byUserId: currentUser?.id || '-',
            byUserName: currentUser?.name || 'System',
          };
          if (editingWO.status === 'Register') {
            const processWorkOrder: WorkOrder = {
              ...savedWorkOrder,
              status: 'Proses',
              statusLog: [
                ...(editingWO.statusLog || []),
                {
                  from: 'Register',
                  to: 'Proses',
                  at: new Date().toISOString(),
                  ...actor,
                  reason: 'Estimasi disetujui dan pekerjaan dikerjakan.',
                },
              ],
            };
            const savedProcessWorkOrder = await updateWorkOrder(editingWO.id, processWorkOrder);
            finalWorkOrder = {
              ...savedProcessWorkOrder,
              status: 'Selesai',
              statusLog: [
                ...(savedProcessWorkOrder.statusLog || []),
                {
                  from: 'Proses',
                  to: 'Selesai',
                  at: new Date().toISOString(),
                  ...actor,
                  reason: 'Pekerjaan selesai dan dilanjutkan ke penagihan.',
                },
              ],
            };
          } else {
            finalWorkOrder = {
              ...savedWorkOrder,
              status: 'Selesai',
              statusLog: [
                ...(editingWO.statusLog || []),
                {
                  from: editingWO.status,
                  to: 'Selesai',
                  at: new Date().toISOString(),
                  ...actor,
                  reason: 'Pekerjaan selesai dan dilanjutkan ke penagihan.',
                },
              ],
            };
          }
        }
        const persistedWorkOrder = await updateWorkOrder(editingWO.id, finalWorkOrder);
        setEditingWO(persistedWorkOrder);
        setFormData(previous => ({ ...previous, status: persistedWorkOrder.status }));
        editorBaselineFingerprint.current = workOrderEditorFingerprint(persistedWorkOrder);
        if (shouldMarkLostSales) {
          lostSalesReason.current = '';
          setSuccessMsg(`${editingWO.woNumber} berhasil disimpan sebagai Lost Sales.`);
        }
        if (serviceEditMode) await refreshData();
        if (!shouldMarkLostSales) setSuccessMsg(
          shouldProcessEditing
            ? `${editingWO.woNumber} berhasil disimpan dan masuk status Dikerjakan.`
            : diagnosisMode
              ? `Diagnosa ${editingWO.woNumber} berhasil disimpan.`
              : `${editingWO.woNumber} berhasil diperbarui.`,
        );
        if (shouldCreateInvoice) {
          handleCloseModal();
          handleOpenInvoiceModal(persistedWorkOrder);
          return;
        }
      } else {
        const created = await addWorkOrder({
          id: Date.now().toString(),
          woNumber,
          ...formData,
          status: shouldProcessNew ? 'Proses' : 'Register',
          statusLog: shouldProcessNew ? [{
            from: 'Register',
            to: 'Proses',
            at: new Date().toISOString(),
            byUserId: currentUser?.id || '-',
            byUserName: currentUser?.name || 'System',
            reason: 'WO dibuat dan langsung diproses.',
          }] : undefined,
          backdateReason: woBackdateReason.trim() || undefined,
          total: totalServices,
          estimateTotal: validBillingTotal(totalServices, formData.billingTreatment) ? totalServices : undefined,
          branchId: targetBranch,
        });
        const bName = data.branches.find(b => b.id === targetBranch)?.name || targetBranch;
        setEditingWO(created);
        editorBaselineFingerprint.current = workOrderEditorFingerprint(created);
        setIsAutoRegisteredDraft(true);
        setShowServiceForm(true);
        setServiceSearch('');
        setDocumentTab('details');
        setProcessingIssues([]);
        setSuccessMsg(`${created.woNumber} berhasil diregistrasikan di ${bName}. Tambahkan layanan lalu simpan.`);
        setTimeout(() => setSuccessMsg(''), 4000);
        return;
      }
      setTimeout(() => setSuccessMsg(''), 4000);
      if (!keepEditorOpenAfterStatusChange) handleCloseModal();
    } catch (err: any) {
      showAccurateNotice('Gagal menyimpan Order Kerja: ' + (err?.message || 'terjadi kesalahan'));
    } finally {
      autoRegisteringRef.current = false;
      setIsAutoRegistering(false);
    }
  };

  const { handleDelete, deleteDialogs } = useWorkOrderDelete({
    editingWO, deleteWorkOrder, closeDetailTab, handleCloseModal, setSuccessMsg,
  });

  // Alur status berurutan: dipanggil dari tombol aksi di kartu WO.
  const requestStatusChange = (wo: WorkOrder, next: WorkOrder['status']) => {
    const canonicalWorkOrder = data.workOrders.find(item => item.id === wo.id) || wo;
    if (!requireEditableWorkOrder(canonicalWorkOrder)) return;
    if (canonicalWorkOrder.status === next) {
      setDetailWO(current => current?.id === canonicalWorkOrder.id ? canonicalWorkOrder : current);
      if (showModal && editingWO?.id === canonicalWorkOrder.id) {
        setEditingWO(canonicalWorkOrder);
        setFormData(current => ({ ...current, status: canonicalWorkOrder.status }));
        editorBaselineFingerprint.current = workOrderEditorFingerprint(canonicalWorkOrder);
      }
      setSuccessMsg(`${canonicalWorkOrder.woNumber}: status sudah ${statusLabel(next)}.`);
      setTimeout(() => setSuccessMsg(''), 3000);
      return;
    }
    if (canonicalWorkOrder.status !== wo.status) {
      setDetailWO(current => current?.id === canonicalWorkOrder.id ? canonicalWorkOrder : current);
      if (showModal && editingWO?.id === canonicalWorkOrder.id) {
        setEditingWO(canonicalWorkOrder);
        setFormData(current => ({ ...current, status: canonicalWorkOrder.status }));
        editorBaselineFingerprint.current = workOrderEditorFingerprint(canonicalWorkOrder);
      }
      showAccurateNotice(`Status ${canonicalWorkOrder.woNumber} telah berubah menjadi ${statusLabel(canonicalWorkOrder.status)}. Periksa status terbaru lalu ulangi aksi.`);
      return;
    }
    if (next === 'Closed' && canonicalWorkOrder.invoiceId) {
      showAccurateNotice(`WO tidak dapat dibatalkan karena sudah terhubung dengan Faktur ${canonicalWorkOrder.invoiceNumber || ''}.`);
      return;
    }
    setStatusReason('');
    const latestWorkOrder = showModal && editingWO?.id === canonicalWorkOrder.id
      ? { ...canonicalWorkOrder, ...formData, status: canonicalWorkOrder.status, total: totalServices }
      : canonicalWorkOrder;
    setEstimatedDurationInput(String((canonicalWorkOrder.estimatedDurationMinutes || 120) / 60));
    setStatusDialog({ wo: latestWorkOrder, next });
  };

  const requestStartProcessing = (wo: WorkOrder, useEditorDraft = false) => {
    if (!requireEditableWorkOrder(wo)) return;
    const services = useEditorDraft ? formData.services : wo.services;
    const total = useEditorDraft ? totalServices : wo.total;
    if (!services.length || !validBillingTotal(total, useEditorDraft ? formData.billingTreatment : wo.billingTreatment)) {
      showAccurateNotice('Tambahkan minimal satu layanan. Untuk total Rp0, pilih Gratis / Goodwill.');
      return;
    }
    const technicianId = useEditorDraft ? formData.technicianId : wo.technicianId;
    if (!technicianId && useEditorDraft) {
      setTechnicianPickOpen(true);
      return;
    }
    if (!technicianId) {
      handleOpenModal(wo, true);
      setDocumentTab('info');
      showAccurateNotice('Pilih Teknisi pada tab Info lainnya sebelum memulai pekerjaan.');
      return;
    }
    if (useEditorDraft) {
      diagnosisSubmitAction.current = 'process';
      void handleSubmit();
      return;
    }
    requestStatusChange(wo, 'Proses');
  };

  const pickTechnicianAndStart = (technicianId: string) => {
    setFormData(current => ({ ...current, technicianId }));
    setTechnicianPickOpen(false);
    setStartAfterTechnicianPick(true);
  };
  // Mulai pekerjaan setelah state teknisi terpasang, supaya validasi simpan melihat teknisinya.
  useEffect(() => {
    if (!startAfterTechnicianPick || !formData.technicianId || !editingWO) return;
    setStartAfterTechnicianPick(false);
    requestStartProcessing(editingWO, true);
  });

  const canShowProcessMenu = (wo: WorkOrder) => (
    (canEditWorkOrderInActiveBranch(wo) && (
      wo.status === 'Register'
      || wo.status === 'Proses'
      || (wo.status === 'Selesai' && !wo.invoiceId)
      || (wo.status === 'Closed' && !wo.continuedToWoId && hasPermission('wo:create'))
    ))
    || Boolean(wo.invoiceId && (hasPermission('invoice:view') || hasPermission('payment:create')))
  );

  const {
    completionWO, completionForm, completionError, isCompletingWO,
    openCompletionModal, closeCompletionModal, changeCompletionBillingTreatment, changeCompletionForm, completeWorkOrder,
    workResultEditor, workComplaintText, setWorkComplaintText, workResultText, setWorkResultText, isSavingWorkResult,
    canEditWorkResult, openWorkResultEditor, closeWorkResultEditor, saveWorkResult,
  } = useWorkOrderCompletion({
    showModal, editingWO, formData, totalServices, currentUser, updateWorkOrder,
    canEditWorkOrderInActiveBranch, requireEditableWorkOrder, setEditingWO, setFormData, setDetailWO, setSuccessMsg,
    editorBaselineFingerprint, workOrderEditorFingerprint, showAccurateNotice,
  });

  const confirmStatusChange = async (reasonOverride?: string) => {
    if (!statusDialog || isChangingStatus) return;
    const { wo: dialogWorkOrder, next } = statusDialog;
    const wo = data.workOrders.find(item => item.id === dialogWorkOrder.id) || dialogWorkOrder;
    if (!requireEditableWorkOrder(wo)) {
      setStatusDialog(null);
      return;
    }
    if (wo.status === next) {
      setStatusDialog(null);
      setStatusReason('');
      setDetailWO(current => current?.id === wo.id ? wo : current);
      if (showModal && editingWO?.id === wo.id) {
        setEditingWO(wo);
        setFormData(current => ({ ...current, status: wo.status }));
        editorBaselineFingerprint.current = workOrderEditorFingerprint(wo);
      }
      setSuccessMsg(`${wo.woNumber}: status sudah ${statusLabel(next)}.`);
      setTimeout(() => setSuccessMsg(''), 3000);
      return;
    }
    if (wo.status !== dialogWorkOrder.status) {
      setStatusDialog(null);
      setStatusReason('');
      setDetailWO(current => current?.id === wo.id ? wo : current);
      if (showModal && editingWO?.id === wo.id) {
        setEditingWO(wo);
        setFormData(current => ({ ...current, status: wo.status }));
        editorBaselineFingerprint.current = workOrderEditorFingerprint(wo);
      }
      showAccurateNotice(`Status ${wo.woNumber} telah berubah menjadi ${workOrderDocumentStatus(wo)}. Periksa status terbaru lalu ulangi aksi.`);
      return;
    }
    setIsChangingStatus(true);
    try {
      if (next === 'Closed' && showModal && editingWO?.id === wo.id && !workOrderViewOnly) {
        lostSalesReason.current = (reasonOverride ?? statusReason).trim();
        diagnosisSubmitAction.current = 'lost';
        setStatusDialog(null);
        setStatusReason('');
        await handleSubmit();
        return;
      }
      const estimatedDurationMinutes = next === 'Proses' ? (parseEstimatedDurationMinutes(estimatedDurationInput) ?? undefined) : undefined;
      const result = await changeWorkOrderStatus(wo.id, next, reasonOverride ?? statusReason, estimatedDurationMinutes);
      if (!result.ok) {
        showAccurateNotice(result.message || 'Perubahan status ditolak.');
        return;
      }
      setSuccessMsg(result.changed === false
        ? `${wo.woNumber}: status sudah ${statusLabel(next)}.`
        : `${wo.woNumber}: status berubah menjadi ${statusLabel(next)}.`);
      setTimeout(() => setSuccessMsg(''), 4000);
      setStatusDialog(null);
      setStatusReason('');
      setEstimatedDurationInput('');
      const changedWorkOrder = result.workOrder || { ...wo, status: next };
      setDetailWO(current => current?.id === wo.id ? changedWorkOrder : current);
      if (showModal && editingWO?.id === wo.id) {
        setEditingWO(changedWorkOrder);
        setFormData(current => ({ ...current, status: changedWorkOrder.status }));
        editorBaselineFingerprint.current = workOrderEditorFingerprint(changedWorkOrder);
      }
    } catch (error: any) {
      showAccurateNotice(`Gagal mengubah status: ${error?.message || 'server tidak merespons'}`);
    } finally {
      setIsChangingStatus(false);
    }
  };

  const handleReopenCompletedWorkOrder = async (wo: WorkOrder) => {
    if (isChangingStatus) return;
    const canonicalWorkOrder = data.workOrders.find(item => item.id === wo.id) || wo;
    if (!requireEditableWorkOrder(canonicalWorkOrder)) return;
    if (canonicalWorkOrder.status === 'Proses') {
      setDetailWO(current => current?.id === canonicalWorkOrder.id ? canonicalWorkOrder : current);
      setSuccessMsg(`${canonicalWorkOrder.woNumber} sudah berstatus Dikerjakan.`);
      setTimeout(() => setSuccessMsg(''), 3000);
      return;
    }
    if (canonicalWorkOrder.status !== wo.status || canonicalWorkOrder.status !== 'Selesai') {
      setDetailWO(current => current?.id === canonicalWorkOrder.id ? canonicalWorkOrder : current);
      showAccurateNotice(`Status ${canonicalWorkOrder.woNumber} telah berubah menjadi ${statusLabel(canonicalWorkOrder.status)}. Periksa status terbaru lalu ulangi aksi.`);
      return;
    }
    if (canonicalWorkOrder.invoiceId || canonicalWorkOrder.invoiceNumber || data.invoices.some(invoice => invoice.woId === canonicalWorkOrder.id)) {
      showAccurateNotice('WO sudah memiliki faktur. Hapus faktur dan pembayarannya terlebih dahulu sebelum mengembalikan WO ke Dikerjakan.');
      return;
    }
    setIsChangingStatus(true);
    try {
      const reason = await askAccurateText({
        title: 'Kembalikan WO ke Dikerjakan',
        message: `Mundur ${canonicalWorkOrder.woNumber} dari Selesai kembali ke Dikerjakan.`,
        label: 'Alasan perubahan',
        initialValue: 'Salah menekan Selesai',
        placeholder: 'Masukkan alasan perubahan',
        confirmLabel: 'Kembalikan',
      });
      if (!reason) return;
      const estimatedDuration = await askAccurateText({
        title: 'Estimasi Pekerjaan',
        message: 'Masukkan estimasi baru untuk pengerjaan ulang.',
        label: 'Durasi (jam)',
        initialValue: String((canonicalWorkOrder.estimatedDurationMinutes || 120) / 60),
        placeholder: 'Contoh: 2',
        confirmLabel: 'Lanjutkan',
      });
      if (!estimatedDuration) return;
      const estimatedMinutes = Math.round(Number(estimatedDuration) * 60);
      const result = await changeWorkOrderStatus(canonicalWorkOrder.id, 'Proses', reason.trim(), estimatedMinutes);
      if (!result.ok) {
        showAccurateNotice(result.message || 'WO tidak dapat dikembalikan ke Dikerjakan.');
        return;
      }
      const reopenedWorkOrder = result.workOrder || { ...canonicalWorkOrder, status: 'Proses' as const };
      setSuccessMsg(result.changed === false
        ? `${canonicalWorkOrder.woNumber} sudah berstatus Dikerjakan.`
        : `${canonicalWorkOrder.woNumber} dikembalikan ke Dikerjakan.`);
      setTimeout(() => setSuccessMsg(''), 4000);
      setDetailWO(current => current?.id === canonicalWorkOrder.id ? reopenedWorkOrder : current);
      if (showModal && editingWO?.id === canonicalWorkOrder.id) {
        setEditingWO(reopenedWorkOrder);
        setFormData(current => ({ ...current, status: reopenedWorkOrder.status }));
        editorBaselineFingerprint.current = workOrderEditorFingerprint(reopenedWorkOrder);
      }
    } catch (error: any) {
      showAccurateNotice(`Gagal mengembalikan WO: ${error?.message || 'server tidak merespons'}`);
    } finally {
      setIsChangingStatus(false);
    }
  };

  const handleOpenInvoiceModal = (wo: WorkOrder) => {
    if (!hasPermission('invoice:create')) {
      showAccurateNotice('Anda tidak memiliki hak untuk membuat faktur.');
      return;
    }
    if (wo.status !== 'Selesai') {
      showAccurateNotice(`WO ${wo.woNumber} masih berstatus ${workOrderDocumentStatus(wo)}. Ubah status menjadi Selesai sebelum membuat faktur.`);
      return;
    }
    // Pembuatan faktur memakai satu alur baku di modul Faktur Penjualan.
    // Parameter woId langsung membuka subtab Data Baru dan memilih WO ini,
    // sehingga tidak ada lagi formulir modal duplikat yang melayang di atas daftar WO.
    window.location.assign(`/invoices?woId=${encodeURIComponent(wo.id)}`);
  };

  const handleOpenInvoiceFromEditor = (wo: WorkOrder) => {
    if (!hasPermission('invoice:create')) {
      showAccurateNotice('Anda tidak memiliki hak untuk membuat faktur.');
      return;
    }
    if (showModal && editingWO?.id === wo.id && hasUnsavedEditorChanges()) {
      showAccurateNotice('Simpan perubahan WO terlebih dahulu sebelum membuat faktur.');
      return;
    }
    const latestWorkOrder = data.workOrders.find(item => item.id === wo.id) || wo;
    handleOpenInvoiceModal(latestWorkOrder);
  };

  const openActiveWorkOrder = async (wo: WorkOrder) => {
    setActiveWoConflict(null);
    const sameBranch = wo.branchId === resolveBranchId();

    if (!sameBranch) {
      openDetailTab(wo);
      return;
    }

    if (wo.status === 'Register') {
      handleOpenDiagnosis(wo);
      return;
    }
    if (wo.status === 'Proses') {
      handleOpenModal(wo);
      return;
    }
    if (wo.status === 'Selesai' && hasPermission('invoice:create') && !wo.invoiceId) {
      handleOpenInvoiceModal(wo);
      return;
    }

    openDetailTab(wo);
  };

  const activeWorkOrderActionLabel = (wo: WorkOrder, sameBranch: boolean) => {
    if (!sameBranch) return 'Buka WO (Read-only, cabang lain)';
    if (wo.status === 'Register') return wo.services.length ? 'Edit Layanan' : '+ Tambah Layanan';
    if (wo.status === 'Proses') return 'Buka Pekerjaan';
    if (wo.status === 'Selesai' && hasPermission('invoice:create') && !wo.invoiceId) return 'Buat Faktur';
    return 'Lihat WO Ini';
  };

  // Cabang aktif user saat ini (untuk melanjutkan pekerjaan)
  const activeBranchId = currentBranchId;

  const submitContinue = async () => {
    if (!continueWO) return;
    if (activeBranchId === 'ALL') {
      showAccurateNotice('Pilih cabang tujuan secara eksplisit sebelum membuat WO lanjutan.');
      return;
    }
    try {
      const created = await continueWorkOrder(continueWO.id, activeBranchId);
      if (created) {
        const tgt = data.branches.find(b => b.id === activeBranchId);
        setSuccessMsg(`${created.woNumber} dibuat di ${tgt?.name} sebagai lanjutan dari ${continueWO.woNumber}.`);
        setTimeout(() => setSuccessMsg(''), 5000);
      }
      setContinueWO(null);
    } catch (error: any) {
      showAccurateNotice(error?.message || 'WO lanjutan gagal dibuat.');
    }
  };

  const statusColors: Record<string, string> = {
    Register: 'bg-slate-100 text-slate-700',
    Proses: 'bg-blue-100 text-blue-800',
    Selesai: 'bg-green-100 text-green-800',
    Closed: 'bg-rose-100 text-rose-800',
  };
  const statusLampColors: Record<string, string> = {
    Register: 'bg-slate-400',
    Proses: 'bg-blue-500',
    Selesai: 'bg-emerald-500',
    Closed: 'bg-rose-500',
  };
  const diagnosisMeasurementLabel = (wo: WorkOrder) => [
    wo.diagnosisTemperature != null ? `Suhu ${wo.diagnosisTemperature}°C` : '',
    wo.diagnosisLp != null ? `LP ${wo.diagnosisLp} PSI` : '',
    wo.diagnosisHp != null ? `HP ${wo.diagnosisHp} PSI` : '',
  ].filter(Boolean).join(' · ');

  const openLinkedInvoice = (wo: WorkOrder) => {
    if (!hasPermission('invoice:view')) {
      showAccurateNotice('Anda tidak memiliki hak untuk melihat faktur.');
      return;
    }
    const invoice = data.invoices.find(item =>
      item.id === wo.invoiceId || item.woId === wo.id || item.invoiceNumber === wo.invoiceNumber
    );
    const target = invoice?.id || wo.invoiceId || wo.invoiceNumber;
    if (!target) return showAccurateNotice('Faktur terkait belum ditemukan.');
    window.location.assign(`/invoices?view=${encodeURIComponent(target)}`);
  };

  const openCustomerPayments = (invoiceId: string, createPayment = false) => {
    const permission = createPayment ? 'payment:create' : 'payment:view';
    if (!hasPermission(permission)) {
      showAccurateNotice(createPayment
        ? 'Anda tidak memiliki hak untuk membuat pembayaran.'
        : 'Anda tidak memiliki hak untuk melihat pembayaran.');
      return;
    }
    window.location.assign(createPayment
      ? `/customer-payments?invoiceId=${encodeURIComponent(invoiceId)}`
      : `/customer-payments?viewInvoiceId=${encodeURIComponent(invoiceId)}`);
  };

  const openLinkedItem = (service: WorkOrderService) => {
    setLinkedServiceDetail(service);
  };
  const linkedServiceMaster = linkedServiceDetail ? masterItemForService(linkedServiceDetail) : undefined;
  const activeServiceEditorItem = serviceEditor
    ? formData.services.find(service => service.id === serviceEditor.id)
    : undefined;
  const activeServiceEditorIndex = activeServiceEditorItem
    ? formData.services.findIndex(service => service.id === activeServiceEditorItem.id)
    : -1;
  const activeServiceEditorMembers = activeServiceEditorIndex >= 0
    ? packageMembersAfterService(formData.services, activeServiceEditorIndex)
    : [];
  const activeServiceEditorMaster = activeServiceEditorItem
    ? masterItemForService(activeServiceEditorItem)
    : undefined;
  const activeServiceEditorTechnician = formData.technicianName
    || editingWO?.technicianName
    || 'Belum dipilih';
  const serviceEditorDetails = activeServiceEditorItem
    ? describeServiceLineMaster({
      lineName: activeServiceEditorItem.name,
      master: activeServiceEditorMaster,
      memberMasters: activeServiceEditorMembers.map(member => masterItemForService(member)),
      branchId: editingWO?.branchId || resolveBranchId(),
      warehouses: data.warehouses,
      warehouseStocks: data.warehouseStocks,
      compatibilityKey: formatVehicleCompatibility,
    })
    : undefined;

  const customerPhoneForWO = (wo: WorkOrder) => {
    const customer = data.customers.find(item =>
      item.id === wo.customerRefId
    );
    if (customer?.phone) return customer.phone;
    const vehicle = data.vehicles.find(item =>
      item.id === wo.vehicleRefId
      || item.plateNumber.replace(/[^a-z0-9]/gi, '').toLowerCase() === wo.plateNumber.replace(/[^a-z0-9]/gi, '').toLowerCase()
    );
    return vehicle?.phone || '—';
  };

  const customerIdentityForWO = (wo: WorkOrder) => {
    const customer = data.customers.find(item =>
      item.id === wo.customerRefId
    );
    const primary = customer?.primaryContactId ? activeContactsById.get(customer.primaryContactId) : undefined;
    const picName = primary?.name || '';
    const companyName = customer?.companyName?.trim() || '';
    const driverName = (wo.driverName || '').trim();
    return {
      title: companyName || customer?.name || wo.customerName,
      picName,
      phone: primary?.phone || customerPhoneForWO(wo),
      driverName: driverName && driverName.toLowerCase() !== picName.toLowerCase() ? driverName : '',
      driverPhone: wo.driverPhone || '',
      showPic: Boolean(picName && picName !== (companyName || customer?.name)),
    };
  };

  const workOrderAuditTimeline = (wo: WorkOrder) => {
    const branchName = data.branches.find(branch => branch.id === wo.branchId)?.name || wo.branchId;
    const events: Array<{ at: string; title: string; description: string; tone: string; linkedWoId?: string }> = [{
      at: wo.createdAt || `${wo.date}T00:00:00`,
      title: 'WO diregister',
      description: `Tanggal transaksi ${formatBusinessDate(wo.date)} · ${branchName} · Input ${wo.createdByName || '-'}`,
      tone: 'bg-blue-600',
    }];
    if (wo.continuedFromWoId) events.push({
      at: wo.createdAt || `${wo.date}T00:00:00`,
      title: `Lanjutan dari ${wo.continuedFromWoNumber || 'WO sebelumnya'}`,
      description: `Asal ${wo.continuedFromBranchName || '-'}`,
      tone: 'bg-violet-600',
      linkedWoId: wo.continuedFromWoId,
    });
    (wo.statusLog || []).forEach(log => {
      const overTime = log.reason?.match(/\[WO_OVERTIME:(start|stop)\]/)?.[1];
      if (overTime) {
        events.push({ at: log.at, title: overTime === 'start' ? 'Mulai Over Time' : 'Akhiri Over Time', description: `Oleh ${log.byUserName || '-'}`, tone: 'bg-orange-500' });
        return;
      }
      const operationalStage = timelineStageFromReason(log.reason || '');
      if (operationalStage) {
        const stage = OPERATIONAL_TIMELINE_STAGES[operationalStage];
        const note = (log.reason || '').replace(/\[WO_TIMELINE_STAGE:(?:diagnosis|approval|parts|working)\]/i, '').trim();
        const isInitialDiagnosis = operationalStage === 'diagnosis' && /^WO diregister\.?$/i.test(note);
        events.push({
          at: log.at,
          title: isInitialDiagnosis ? 'Diagnosa dimulai' : stage.title,
          description: `Oleh ${log.byUserName || '-'}${!isInitialDiagnosis && note ? ` · ${note}` : ''}`,
          tone: stage.tone,
        });
        return;
      }
      if (log.from === log.to) return;
      events.push({
        at: log.at,
        title: `${statusLabel(log.from)} → ${statusLabel(log.to)}`,
        description: `Oleh ${log.byUserName || '-'}${log.reason ? ` · ${log.reason}` : ''}`,
        tone: 'bg-amber-500',
      });
    });
    const finance = financialTimelineFor(financialTimeline, wo.id);
    if (finance.invoice) {
      const invoice = finance.invoice;
      const completionLog = [...(wo.statusLog || [])].reverse().find(log => log.to === 'Selesai');
      const completionTime = completionLog ? new Date(completionLog.at).getTime() : Number.NaN;
      const invoiceAuditAt = invoice.createdAt || `${invoice.date}T23:57:00`;
      const invoiceTime = new Date(invoiceAuditAt.includes('T') ? invoiceAuditAt : invoiceAuditAt.replace(' ', 'T')).getTime();
      if (!Number.isNaN(completionTime) && !Number.isNaN(invoiceTime) && invoiceTime < completionTime) {
        events.push({
          at: invoiceAuditAt,
          title: 'Anomali urutan audit',
          description: `Faktur ${invoice.invoiceNumber} tercatat sebelum WO berstatus Selesai. Riwayat ini perlu diperiksa; sistem tidak mengubah urutannya secara semu.`,
          tone: 'bg-red-600',
        });
      }
      events.push({
        at: invoiceAuditAt,
        title: `Faktur ${invoice.invoiceNumber} dibuat`,
        description: `Tanggal faktur ${formatBusinessDate(invoice.date)} · Total Rp ${Number(invoice.total).toLocaleString('id-ID')}`,
        tone: 'bg-emerald-600',
      });
      finance.payments.forEach(payment => events.push({
        at: payment.createdAt || `${payment.date}T23:58:00`,
        title: `Pembayaran ${payment.paymentNumber}`,
        description: `Rp ${Number(payment.amount).toLocaleString('id-ID')} · ${payment.paymentMethod}${payment.accountName ? ` → ${payment.accountName}` : ''} · Input ${payment.createdByName || '-'}`,
        tone: 'bg-green-600',
      }));
      finance.paymentAudits.filter(audit => audit.action === 'delete').forEach(audit => events.push({
        at: audit.createdAt || invoice.updatedAt || `${invoice.date}T23:59:00`,
        title: `Pembayaran ${audit.paymentNumber || '-'} dihapus`,
        description: `Rp ${Number(audit.amount).toLocaleString('id-ID')} · Oleh ${audit.userName || '-'}${audit.reason ? ` · ${audit.reason}` : ''}`,
        tone: 'bg-red-600',
      }));
      if (invoice.status === 'Lunas') {
        const lastPayment = finance.payments[finance.payments.length - 1];
        events.push({
          at: lastPayment?.createdAt || invoice.updatedAt || invoice.createdAt || `${invoice.date}T23:59:30`,
          title: 'Faktur Lunas',
          description: `Total pembayaran Rp ${Number(invoice.payment).toLocaleString('id-ID')} dari nilai faktur Rp ${Number(invoice.total).toLocaleString('id-ID')}`,
          tone: 'bg-green-800',
        });
      }
    }
    if (wo.continuedToWoId) events.push({
      at: wo.continuedAt || data.workOrders.find(item => item.id === wo.continuedToWoId)?.createdAt || wo.updatedAt || wo.date,
      title: `Dilanjutkan ke ${wo.continuedToWoNumber || 'WO baru'}`,
      description: `${wo.continuedToBranchName || data.branches.find(branch => branch.id === wo.continuedBranchId)?.name || '-'} · Oleh ${wo.continuedByName || '-'}`,
      tone: 'bg-violet-600',
      linkedWoId: wo.continuedToWoId,
    });
    return events.sort((left, right) => {
      const leftTime = new Date(left.at.includes('T') ? left.at : left.at.replace(' ', 'T')).getTime();
      const rightTime = new Date(right.at.includes('T') ? right.at : right.at.replace(' ', 'T')).getTime();
      return (Number.isNaN(leftTime) || Number.isNaN(rightTime)) ? left.at.localeCompare(right.at) : leftTime - rightTime;
    });
  };

  const formatShareDate = (date: string) => {
    const [year, month, day] = date.split('-');
    return year && month && day ? `${Number(day)}/${Number(month)}/${year}` : date;
  };

  const workOrderShareText = (wo: WorkOrder) => {
    const vehicle = data.vehicles.find(item =>
      item.id === wo.vehicleRefId
      || item.plateNumber.replace(/[^a-z0-9]/gi, '').toLowerCase() === wo.plateNumber.replace(/[^a-z0-9]/gi, '').toLowerCase()
    );
    const vehicleLabel = vehicle
      ? `${vehicle.brand} ${vehicle.model}${vehicle.year ? ` ${vehicle.year}` : ''}${vehicle.color ? ` (${vehicle.color})` : ''}`
      : wo.vehicleInfo;
    const customerName = data.customers.find(item => item.id === wo.customerRefId)?.name ?? wo.customerName;
    const inputBy = wo.statusLog?.[0]?.byUserName || currentUser?.name || '-';
    const phone = customerPhoneForWO(wo).replace(/^[—–-]+$/, '');
    const measurement = [
      wo.diagnosisTemperature != null ? `Suhu ${wo.diagnosisTemperature}°C` : '',
      wo.diagnosisLp != null ? `LP ${wo.diagnosisLp} PSI` : '',
      wo.diagnosisHp != null ? `HP ${wo.diagnosisHp} PSI` : '',
    ].filter(Boolean).join(' · ');
    return `${wo.woNumber} ( ${formatShareDate(wo.date)} )\n🚗 ${wo.plateNumber} – ${vehicleLabel}\n👤 ${customerName}${phone ? ` ${phone}` : ''}\nKeluhan: ${wo.description?.trim() || '-'}${wo.findings ? `\nHasil diagnosa: ${wo.findings}` : ''}${measurement ? `\nPengukuran: ${measurement}` : ''}\nInput: ${inputBy}`;
  };

  const copyWorkOrder = async (wo: WorkOrder) => {
    try {
      await navigator.clipboard.writeText(workOrderShareText(wo));
      setSuccessMsg(`${wo.woNumber} berhasil disalin.`);
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch {
      showAccurateNotice('Teks WO gagal disalin. Izinkan akses clipboard lalu coba lagi.');
    }
  };

  const shareWorkOrderToWhatsApp = (wo: WorkOrder) => {
    window.open(`https://wa.me/?text=${encodeURIComponent(workOrderShareText(wo))}`, '_blank', 'noopener,noreferrer');
  };

  const handleRefresh = async () => {
    await refreshData();
  };

  const openNewRegistration = () => {
    if (showModal && !diagnosisMode && !serviceEditMode && !editingWO) return;
    if (currentBranchId === 'ALL') {
      showAccurateNotice('Pilih cabang aktif dulu dari menu dropdown di header sebelum membuat registrasi WO.');
      return;
    }
    handleOpenModal();
  };

  const canStartReturnWork = (wo: WorkOrder) => eligibleTechnicians.some(user => user.id === wo.technicianId)
    && wo.services.length > 0 && wo.services.every(service => canReuseEstimateService(service, data.items))
    && validBillingTotal(wo.total, wo.billingTreatment);

  const createLostSalesReturn = async (issue: 'same' | 'different') => {
    if (!lostSalesFollowUp || isFollowingUpLostSales) return;
    const sourceWO = data.workOrders.find(item => item.id === lostSalesFollowUp.id);
    if (!sourceWO || sourceWO.status !== 'Closed' || sourceWO.continuedToWoId) {
      setLostSalesFollowUp(null);
      showAccurateNotice(sourceWO?.continuedToWoNumber
        ? `Kunjungan berikutnya sudah tercatat pada ${sourceWO.continuedToWoNumber}.`
        : 'WO ini sudah tidak tersedia untuk tindak lanjut Lost Sales.');
      return;
    }
    if (!requireEditableWorkOrder(sourceWO)) return;
    if (!hasPermission('wo:create')) {
      showAccurateNotice('Hak Buat WO diperlukan untuk mencatat kunjungan baru.');
      return;
    }
    const activeWO = findActiveWoByPlate(sourceWO.plateNumber);
    if (activeWO) {
      setLostSalesFollowUp(null);
      setActiveWoConflict(activeWO);
      return;
    }
    setIsFollowingUpLostSales(true);
    try {
      let complaint = issue === 'same' ? sourceWO.description?.trim() : '';
      if (!complaint) {
        complaint = await askAccurateText({
          title: 'Keluhan pada WO Baru',
          message: `Masukkan keluhan untuk kunjungan setelah ${sourceWO.woNumber}.`,
          label: 'Keluhan pelanggan',
          confirmLabel: 'Lanjutkan',
        }) || '';
        if (!complaint) return;
      }
      let estimatedDurationMinutes: number | undefined;
      if (issue === 'same' && canStartReturnWork(sourceWO)) {
        const entered = await askAccurateText({
          title: 'Estimasi Pekerjaan',
          message: 'Konfirmasi durasi untuk mulai mengerjakan WO baru.',
          label: 'Durasi (jam)',
          initialValue: String((sourceWO.estimatedDurationMinutes || 120) / 60),
          placeholder: 'Contoh: 2',
          confirmLabel: 'Buat WO dan mulai',
        });
        if (entered === null) return;
        estimatedDurationMinutes = Math.round(Number(entered) * 60);
        if (!Number.isInteger(estimatedDurationMinutes) || estimatedDurationMinutes < 15 || estimatedDurationMinutes > 1440) {
          showAccurateNotice('Estimasi pekerjaan wajib diisi antara 15 menit sampai 24 jam.');
          return;
        }
      }
      const created = await continueWorkOrder(sourceWO.id, activeBranchId, { issue, complaint, estimatedDurationMinutes });
      if (!created) throw new Error('WO asal tidak tersedia.');
      setLostSalesFollowUp(null);
      setSuccessMsg(`${created.woNumber} dibuat sebagai tindak lanjut ${sourceWO.woNumber}.`);
      handleOpenModal(created);
    } catch (error: any) {
      showAccurateNotice(error?.message || 'Gagal membuat WO baru dari Lost Sales.');
    } finally {
      setIsFollowingUpLostSales(false);
    }
  };

  const entryGuidanceOnly = processingIssues.length > 0
    && processingIssues.every(issue => WO_ENTRY_GUIDANCE_ISSUES.includes(issue as typeof WO_ENTRY_GUIDANCE_ISSUES[number]));
  const firstEntryGuidance = WO_ENTRY_GUIDANCE_ISSUES.find(issue => processingIssues.includes(issue));
  const entryGuidanceMessage = firstEntryGuidance === 'Pelanggan harus diisi'
    ? 'Mulai dengan memilih Pelanggan terlebih dahulu.'
    : firstEntryGuidance === 'Kendaraan harus diisi'
      ? 'Selanjutnya, pilih Kendaraan pelanggan.'
      : 'Lengkapi Keluhan Pelanggan sebelum Register.';
  const closeProcessingIssues = () => {
    const firstIssue = processingIssues[0];
    setProcessingIssues([]);
    if (!entryGuidanceOnly) return;
    window.setTimeout(() => {
      const selector = firstIssue === 'Pelanggan harus diisi'
        ? 'input[placeholder="Ketik nama, HP, atau nopol..."]'
        : firstIssue === 'Kendaraan harus diisi'
          ? 'input[placeholder="Ketik nomor plat kendaraan..."]'
          : 'input[placeholder="Cari atau ketik keluhan..."]';
      document.querySelector<HTMLElement>(selector)?.focus();
    }, 0);
  };

  const workOrderListProps = {
    data,
    saveInvoiceReceipt: hasPermission('invoice:edit') ? setInvoiceReceiptNumber : undefined,
    statusColors,
    attentionByWorkOrderId,
    customerIdentityForWO,
    hasPermission,
    canShowAdminRowActions,
    canEditWorkOrderInActiveBranch,
    openWorkOrderStandard,
    handleOpenModal,
    handleDelete,
  };

  return (
    <div className="app-module-page">
      <div className={`${ui.childBar} ${showModal ? '!hidden lg:!flex' : ''}`}>
        <button type="button" onClick={() => { void requestCloseEditor(); }} className={ui.childListTab} title="Daftar Order Kerja">
          <List size={20} />
        </button>
        {showModal && diagnosisMode && editingWO ? (
          <button
            type="button"
            className={`${ui.childTabActive} gap-2 px-5 text-sm`}
          >
            <Wrench className="h-4 w-4" /> DIAGNOSA {editingWO.woNumber}
            <X className="ml-1 h-4 w-4" onClick={(event) => { event.stopPropagation(); void requestCloseEditor(); }} />
          </button>
        ) : showModal && editingWO ? (
          <button type="button" className={`${ui.childTabActive} gap-2 px-5 text-sm`}>
            <FileText className="h-4 w-4" />
            {editingWO.woNumber}
            <X className="ml-1 h-4 w-4" onClick={(event) => { event.stopPropagation(); void requestCloseEditor(); }} />
          </button>
        ) : showModal && hasPermission('wo:create') ? (
          <button type="button" className={`${ui.childTabActive} gap-2 px-5 text-sm`}>
            Data Baru
            <X className="ml-1 h-4 w-4" onClick={(event) => { event.stopPropagation(); requestCloseEditor(); }} />
          </button>
        ) : null}
        {!showModal && (
          <div className="hidden min-w-0 items-end gap-0.5 overflow-x-auto lg:flex">
            {detailTabIds.map(tabId => {
              const tabWO = data.workOrders.find(wo => wo.id === tabId);
              if (!tabWO) return null;
              const active = detailWO?.id === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setDetailWO(tabWO)}
                  className={`${childTabClass(active)} max-w-[230px] flex-shrink-0 gap-2 px-4 text-sm`}
                  title={tabWO.woNumber}
                >
                  <span className="truncate font-mono">{tabWO.woNumber}</span>
                  <X className="h-4 w-4 flex-shrink-0" onClick={(event) => { event.stopPropagation(); closeDetailTab(tabId); }} />
                </button>
              );
            })}
          </div>
        )}
        <div className="ml-auto flex h-10 items-center gap-2 border-b-0 px-2">
          <button type="button" onClick={() => window.open('/help?article=alur-order-kerja', '_blank')} className="flex h-8 w-10 items-center justify-center rounded bg-amber-500 text-white" title="Panduan Order Kerja"><Lightbulb className="h-4 w-4" /></button>
        </div>
      </div>
      <div className="app-module-panel app-fill-stack">

      {!showModal && !detailWO && <>
      {/* Success Message */}
      {successMsg && (
        <div className="bg-green-50 border border-green-200 rounded-xl p-4 flex items-center gap-3 animate-pulse">
          <CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0" />
          <p className="text-sm font-medium text-green-800">{successMsg}</p>
        </div>
      )}

      {/* Filters */}
      <WorkOrderListToolbar
        filters={workOrderListFilters}
        resetWorkOrderFilters={resetWorkOrderFilters}
        hasPermission={hasPermission}
        openNewRegistration={openNewRegistration}
        handleRefresh={handleRefresh}
        isLoading={isLoading}
        desktopWOs={desktopWOs}
        printWorkOrder={printWorkOrder}
        workOrderCount={filteredWOs.length}
        columnPicker={
            <WorkOrderColumnPicker
              open={showColumnPicker}
              isColumnVisible={isColumnVisible}
              onToggleOpen={() => setShowColumnPicker(value => !value)}
              onClose={() => setShowColumnPicker(false)}
              onToggleColumn={toggleColumn}
              onShowColumns={updateVisibleColumns}
              onResetLayout={workOrderTable.resetLayout}
            />
        }
      />

      {/* Daftar WO desktop */}
      <WorkOrderDesktopTable
        workOrders={desktopWOs}
        columns={orderedVisibleWorkOrderColumns}
        table={workOrderTable}
        {...workOrderListProps}
        openCustomerPayments={openCustomerPayments}
        handleOpenInvoiceModal={handleOpenInvoiceModal}
        shareWorkOrderToWhatsApp={shareWorkOrderToWhatsApp}
      />

      {/* Ringkasan WO di HP */}
      <WorkOrderMobileList workOrders={filteredWOs} {...workOrderListProps} />

      </>}

      {/* Detail WO: layar penuh di HP, subtab penuh di desktop. */}
      {detailWO && (
        <WorkOrderDetailView
          detailWO={detailWO}
          branchName={data.branches.find(b => b.id === detailWO.branchId)?.name}
          statusColors={statusColors}
          hasPermission={hasPermission}
          canShowAdminRowActions={canShowAdminRowActions}
          financialTimelineLoading={financialTimelineLoading}
          canShowProcessMenu={canShowProcessMenu}
          canEditWorkOrderInActiveBranch={canEditWorkOrderInActiveBranch}
          canEditWorkResult={canEditWorkResult}
          isPackageMemberService={isPackageMemberService}
          isPackageHeaderService={isPackageHeaderService}
          packageMembersAfterService={packageMembersAfterService}
          serviceReceiptName={serviceReceiptName}
          serviceItemCode={serviceItemCode}
          serviceBarcodeOrCode={serviceBarcodeOrCode}
          customerPhoneForWO={customerPhoneForWO}
          diagnosisMeasurementLabel={diagnosisMeasurementLabel}
          workOrderAuditTimeline={workOrderAuditTimeline}
          printWorkOrder={printWorkOrder}
          openLinkedInvoice={openLinkedInvoice}
          requestStartProcessing={requestStartProcessing}
          requestStatusChange={requestStatusChange}
          openCompletionModal={openCompletionModal}
          handleOpenInvoiceModal={handleOpenInvoiceModal}
          handleReopenCompletedWorkOrder={handleReopenCompletedWorkOrder}
          openCustomerPayments={openCustomerPayments}
          setLostSalesFollowUp={setLostSalesFollowUp}
          handleOpenModal={handleOpenModal}
          closeDetailTab={closeDetailTab}
          openLinkedItem={openLinkedItem}
          openWorkResultEditor={openWorkResultEditor}
          handleOpenDiagnosis={handleOpenDiagnosis}
          setDetailWO={setDetailWO}
        />
      )}

      {accurateDialogs}

      {deleteDialogs}

      {lostSalesFollowUp && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-gradient-to-r from-rose-600 to-orange-500 px-5 py-4 text-white">
              <div>
                <h3 className="font-bold">Tindak Lanjut Lost Sales</h3>
                <p className="mt-0.5 font-mono text-xs text-rose-100">{lostSalesFollowUp.woNumber}</p>
              </div>
              <button type="button" onClick={() => setLostSalesFollowUp(null)} className="rounded-lg p-2 hover:bg-white/20" aria-label="Tutup"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4 p-5">
              <div className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
                <p className="font-semibold text-gray-900">{lostSalesFollowUp.customerName}</p>
                <p>{lostSalesFollowUp.plateNumber} · {lostSalesFollowUp.vehicleInfo}</p>
                <p className="mt-2 text-xs text-gray-500">Alasan Lost Sales: {lostSalesFollowUp.cancelReason || '-'}</p>
              </div>
              <p className="text-sm font-semibold text-gray-800">Buat WO baru untuk kunjungan ini</p>
              <button type="button" disabled={isFollowingUpLostSales} onClick={() => void createLostSalesReturn('same')} className="w-full rounded-xl border border-blue-200 bg-blue-50 p-4 text-left transition-colors hover:bg-blue-100 disabled:opacity-50">
                <span className="block font-semibold text-blue-900">Masalah sama</span>
                <span className="mt-1 block text-xs text-blue-700">Salin keluhan, diagnosa, dan layanan yang masih tersedia beserta harga estimasinya. {canStartReturnWork(lostSalesFollowUp) ? 'Konfirmasi durasi untuk mulai bekerja.' : 'Tinjau estimasi dan teknisi di WO baru sebelum mulai bekerja.'}</span>
              </button>
              <button type="button" disabled={isFollowingUpLostSales} onClick={() => void createLostSalesReturn('different')} className="w-full rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-left transition-colors hover:bg-emerald-100 disabled:opacity-50">
                <span className="block font-semibold text-emerald-900">Masalah berbeda</span>
                <span className="mt-1 block text-xs text-emerald-700">Isi keluhan baru untuk pelanggan dan kendaraan yang sama.</span>
              </button>
              <button type="button" disabled={isFollowingUpLostSales} onClick={() => setLostSalesFollowUp(null)} className="w-full rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">Batal</button>
            </div>
          </div>
        </div>
      )}
      {processingIssues.length > 0 && (
        <ProcessingIssuesDialog
          issues={processingIssues}
          guidanceOnly={entryGuidanceOnly}
          guidanceSteps={[
            { issue: 'Pelanggan harus diisi', label: 'Pilih Pelanggan', complete: Boolean(formData.customerRefId) },
            { issue: 'Kendaraan harus diisi', label: 'Pilih Kendaraan', complete: Boolean(formData.vehicleRefId) },
            { issue: 'Keluhan pelanggan harus diisi', label: 'Isi Keluhan Pelanggan', complete: Boolean(formData.description.trim()) },
          ]}
          guidanceMessage={entryGuidanceMessage}
          onClose={closeProcessingIssues}
        />
      )}
      {/* Data Baru / Edit: subtab penuh pada desktop, modal pada mobile */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/50 p-0 sm:items-center sm:p-4 lg:static lg:z-auto lg:block lg:bg-transparent lg:px-0 lg:pb-3 lg:pt-0">
          <div className="flex h-[100dvh] max-h-[100dvh] w-full max-w-3xl flex-col overflow-hidden rounded-none bg-white shadow-2xl sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:rounded-xl lg:block lg:h-auto lg:max-h-none lg:max-w-none lg:overflow-visible lg:rounded-md lg:border lg:border-gray-200 lg:bg-[var(--app-canvas)] lg:shadow-sm">
            <WorkOrderEditorMobileHeader
              editingWO={editingWO}
              diagnosisMode={diagnosisMode}
              formData={formData}
              data={data}
              resolveBranchId={resolveBranchId}
              selectedBranchLabel={selectedBranchLabel}
              statusLabel={statusLabel}
              statusLampColors={statusLampColors}
              requestCloseEditor={requestCloseEditor}
              printEditorWorkOrder={printEditorWorkOrder}
              printEditorQuotation={printEditorQuotation}
              shareWorkOrderToWhatsApp={shareWorkOrderToWhatsApp}
              copyWorkOrder={copyWorkOrder}
            />

            <form id="work-order-entry-form" data-wo-ui-standard={WORK_ORDER_UI_STANDARD_VERSION} onSubmit={handleSubmit} className="relative min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 pb-5 sm:space-y-6 sm:p-6 lg:max-h-[calc(100dvh-150px)] lg:space-y-3 lg:overflow-y-auto lg:bg-[var(--app-canvas)] lg:p-2 lg:pr-[104px]">
              <WorkOrderActionRail
                editingWO={editingWO}
                workOrderViewOnly={workOrderViewOnly}
                editorHasUnsavedChanges={editorHasUnsavedChanges}
                isAutoRegistering={isAutoRegistering}
                diagnosisSubmitAction={diagnosisSubmitAction}
                handleSubmit={handleSubmit}
                openActionRailMenu={openActionRailMenu}
                setOpenActionRailMenu={setOpenActionRailMenu}
                canShowAdminRowActions={canShowAdminRowActions}
                canDeleteEditingWorkOrder={canDeleteEditingWorkOrder}
                handleDelete={handleDelete}
                printEditorWorkOrder={printEditorWorkOrder}
                printEditorQuotation={printEditorQuotation}
                shareWorkOrderToWhatsApp={shareWorkOrderToWhatsApp}
                setDocumentTab={setDocumentTab}
                hasPermission={hasPermission}
                canEditWorkOrderInActiveBranch={canEditWorkOrderInActiveBranch}
                customerVehicleCorrectionUnlocked={customerVehicleCorrectionUnlocked}
                setShowCustomerVehicleCorrectionForm={setShowCustomerVehicleCorrectionForm}
                copyWorkOrder={copyWorkOrder}
              />
              {/* Blok simpan jika masih Semua Cabang */}
              {currentBranchId === 'ALL' && !editingWO && (
                <WorkOrderBranchRequiredNotice />
              )}
              {diagnosisMode && editingWO ? (
                <div className="space-y-3">
                  <WorkOrderDiagnosisSummary
                    editingWO={editingWO}
                    selectedCustomer={selectedCustomer}
                    customerPhoneForWO={customerPhoneForWO}
                  />
                </div>
              ) : <>
              {/* Baris utama Accurate: pelanggan + kendaraan; kelompok tanggal dirapatkan ke kanan dengan urutan tanggal, edit, waktu. */}
              <div className="grid grid-cols-1 items-start gap-2 lg:w-full lg:grid-cols-[85px_minmax(0,324px)_minmax(0,260px)_minmax(16px,1fr)_64px_142px_132px] lg:gap-x-1">
                <WorkOrderPartyFields
                  editingWO={editingWO}
                  formData={formData}
                  setFormData={setFormData}
                  customerVehicleLocked={customerVehicleLocked}
                  selectedCustomer={selectedCustomer}
                  customerPhoneForWO={customerPhoneForWO}
                  handleCustomerSelect={handleCustomerSelect}
                  handleVehicleSelect={handleVehicleSelect}
                  handleNewCustomerCreated={handleNewCustomerCreated}
                  handleNewVehicleCreated={handleNewVehicleCreated}
                  showQuickContact={showQuickContact}
                  setShowQuickContact={setShowQuickContact}
                  woDateUnlocked={woDateUnlocked}
                  setWoDateUnlocked={setWoDateUnlocked}
                  lockWoDate={lockWoDate}
                  woDateLockHint={woDateLockHint}
                  hasPermission={hasPermission}
                  showAccurateNotice={showAccurateNotice}
                />
                {!isAutoRegisteredDraft && (
                  <WorkOrderComplaintActions
                    editingWO={editingWO}
                    workOrderViewOnly={workOrderViewOnly}
                    canEditWorkOrderInActiveBranch={canEditWorkOrderInActiveBranch}
                    hasPermission={hasPermission}
                    formData={formData}
                    setFormData={setFormData}
                    totalServices={totalServices}
                    complaintTemplates={complaintTemplates}
                    openComplaintEditor={openComplaintEditor}
                    statusColors={statusColors}
                    statusLampColors={statusLampColors}
                    requestStartProcessing={requestStartProcessing}
                    requestStatusChange={requestStatusChange}
                    openCompletionModal={openCompletionModal}
                    handleOpenInvoiceFromEditor={handleOpenInvoiceFromEditor}
                    handleReopenCompletedWorkOrder={handleReopenCompletedWorkOrder}
                    setLostSalesFollowUp={setLostSalesFollowUp}
                  />
                )}
                <WorkOrderMobileDateTime
                  formData={formData}
                  setFormData={setFormData}
                  woDateUnlocked={woDateUnlocked}
                  setWoDateUnlocked={setWoDateUnlocked}
                  lockWoDate={lockWoDate}
                  woDateLockHint={woDateLockHint}
                  hasPermission={hasPermission}
                  showAccurateNotice={showAccurateNotice}
                />
              </div>
              {showCustomerVehicleCorrectionForm && !customerVehicleCorrectionUnlocked && (
                <WorkOrderCorrectionReasonForm
                  customerVehicleCorrectionReason={customerVehicleCorrectionReason}
                  setCustomerVehicleCorrectionReason={setCustomerVehicleCorrectionReason}
                  setCustomerVehicleCorrectionUnlocked={setCustomerVehicleCorrectionUnlocked}
                  setShowCustomerVehicleCorrectionForm={setShowCustomerVehicleCorrectionForm}
                />
              )}
              {customerVehicleReady && !customerVehicleLocked && (selectedCustomerPeople.length > 0 || showQuickContact) && (
                <WorkOrderVisitContacts
                  formData={formData}
                  selectedCustomer={selectedCustomer}
                  primaryContact={primaryContact}
                  selectedCustomerPeople={selectedCustomerPeople}
                  selectVisitContact={selectVisitContact}
                  deleteQuickContact={deleteQuickContact}
                  quickContactDeletingId={quickContactDeletingId}
                  showQuickContact={showQuickContact}
                  quickContact={quickContact}
                  setQuickContact={setQuickContact}
                  cancelQuickContact={cancelQuickContact}
                  saveQuickContact={saveQuickContact}
                  quickContactSaving={quickContactSaving}
                />
              )}
              {data.settings.security.requireBackdateReason !== false && formData.date < localDateKey() && (
                <div className="grid grid-cols-1 md:grid-cols-2"><span /><input required value={woBackdateReason} onChange={(e) => setWoBackdateReason(e.target.value)} placeholder="Alasan tanggal WO dimundurkan" className="w-full px-4 py-2.5 border border-amber-400 bg-amber-50 rounded-lg" /></div>
              )}

              </>}

              <DocumentSheet data-wo-document-shell className="min-h-0 sm:min-h-[320px]" tabs={{ active: documentTab, onChange: setDocumentTab, showMobileLabels: true }}>
              {documentTab === 'details' && <div className="p-2.5 sm:p-3">
              {/* Layanan langsung tersedia pada WO baru; tetap dipakai saat diagnosa/edit pekerjaan. */}
              <div>
                {showServiceForm && (
                  <WorkOrderServicePicker
                    quickServicesRef={quickServicesRef}
                    editingWO={editingWO}
                    formData={formData}
                    isPackageMemberService={isPackageMemberService}
                    customerVehicleReady={customerVehicleReady}
                    isAutoRegistering={isAutoRegistering}
                    availableServiceItems={availableServiceItems}
                    isItemAdded={isItemAdded}
                    compatibilityBadge={compatibilityBadge}
                    hasPermission={hasPermission}
                    isServiceSearching={isServiceSearching}
                    serviceSearch={serviceSearch}
                    serviceSearchFocused={serviceSearchFocused}
                    setServiceSearch={setServiceSearch}
                    setServiceSearchFocused={setServiceSearchFocused}
                    setShowQuickAddItem={setShowQuickAddItem}
                    showQuickServices={showQuickServices}
                    toggleQuickServices={toggleQuickServices}
                    selectQuickService={selectQuickService}
                    handleUseItem={handleUseItem}
                  />
                )}

                <WorkOrderServiceLines
                  formData={formData}
                  isPackageHeaderService={isPackageHeaderService}
                  isPackageMemberService={isPackageMemberService}
                  openServiceEditor={openServiceEditor}
                  selectedServiceId={selectedServiceId}
                  serviceReceiptName={serviceReceiptName}
                  serviceItemCode={serviceItemCode}
                  serviceBarcodeOrCode={serviceBarcodeOrCode}
                />

                <WorkOrderSummaryFooter
                  editingWO={editingWO}
                  formData={formData}
                  setFormData={setFormData}
                  serviceEditorReadOnly={serviceEditorReadOnly}
                  totalServices={totalServices}
                />
              </div>

              {/* Pengukuran dan total; teknisi serta hasil kerja berada di tab Info lainnya. */}
              {editingWO && diagnosisMode && <div className="grid items-stretch justify-end gap-3 lg:grid-cols-[minmax(210px,1fr)]">
                <WorkOrderDiagnosisMeasurements
                  formData={formData}
                  setFormData={setFormData}
                />
              </div>}
              </div>}

              {documentTab === 'info' && (
                <WorkOrderInfoPane
                  editingWO={editingWO}
                  data={data}
                  infoBranchId={infoBranchId}
                  formData={formData}
                  setFormData={setFormData}
                  eligibleTechnicians={eligibleTechnicians}
                  assignedAssistantTechnicians={assignedAssistantTechnicians}
                  infoPanelLocked={infoPanelLocked}
                  infoPanelInvoiceLocked={infoPanelInvoiceLocked}
                  infoMobilePane={infoMobilePane}
                  setInfoMobilePane={setInfoMobilePane}
                  financialTimelineLoading={financialTimelineLoading}
                  workNoteEntries={workNoteEntries}
                  workNoteDraft={workNoteDraft}
                  setWorkNoteDraft={setWorkNoteDraft}
                  workNoteError={workNoteError}
                  setWorkNoteError={setWorkNoteError}
                  workNoteModalOpen={workNoteModalOpen}
                  setWorkNoteModalOpen={setWorkNoteModalOpen}
                  isAddingWorkNote={isAddingWorkNote}
                  addWorkNote={addWorkNote}
                  workOrderAuditTimeline={workOrderAuditTimeline}
                />
              )}

              {documentTab === 'estimate' && (
                <WorkOrderEstimatePane
                  formData={formData}
                  totalServices={totalServices}
                  isPackageMemberService={isPackageMemberService}
                  serviceReceiptName={serviceReceiptName}
                />
              )}

              {documentTab === 'payment' && (
                <WorkOrderPaymentPane
                  editingWO={editingWO}
                  financialTimeline={financialTimeline}
                  financialTimelineLoading={financialTimelineLoading}
                  hasPermission={hasPermission}
                  canEditWorkOrderInActiveBranch={canEditWorkOrderInActiveBranch}
                  handleOpenInvoiceFromEditor={handleOpenInvoiceFromEditor}
                  openCustomerPayments={openCustomerPayments}
                />
              )}
              </DocumentSheet>
            </form>

              {/* Aksi mobile berada di luar area scroll agar tidak menutupi isi form. */}
              <WorkOrderMobileFooter
                editingWO={editingWO}
                formData={formData}
                totalServices={totalServices}
                isPackageMemberService={isPackageMemberService}
                workOrderViewOnly={workOrderViewOnly}
                canEditWorkOrderInActiveBranch={canEditWorkOrderInActiveBranch}
                hasPermission={hasPermission}
                mobileProcessMenuOpen={mobileProcessMenuOpen}
                setMobileProcessMenuOpen={setMobileProcessMenuOpen}
                requestCloseEditor={requestCloseEditor}
                requestStartProcessing={requestStartProcessing}
                requestStatusChange={requestStatusChange}
                openCompletionModal={openCompletionModal}
                handleOpenInvoiceFromEditor={handleOpenInvoiceFromEditor}
                handleReopenCompletedWorkOrder={handleReopenCompletedWorkOrder}
                setLostSalesFollowUp={setLostSalesFollowUp}
                diagnosisMode={diagnosisMode}
                diagnosisSubmitAction={diagnosisSubmitAction}
                handleSubmit={handleSubmit}
                infoPanelLocked={infoPanelLocked}
                editorHasUnsavedChanges={editorHasUnsavedChanges}
                isAutoRegistering={isAutoRegistering}
              />
          </div>
        </div>
      )}

      {/* ===== Peringatan: WO aktif sudah ada untuk plat ini ===== */}
      {activeWoConflict && (() => {
        const conflict = activeWoConflict;
        const sameBranch = conflict.branchId === resolveBranchId();
        return (
          <ActiveWorkOrderConflictDialog
            conflict={conflict}
            sameBranch={sameBranch}
            branchName={data.branches.find(b => b.id === conflict.branchId)?.name || conflict.branchId}
            statusText={statusLabel(conflict.status)}
            openActionLabel={activeWorkOrderActionLabel(conflict, sameBranch)}
            onClose={() => setActiveWoConflict(null)}
            onContinueHere={() => { setActiveWoConflict(null); setContinueWO(conflict); }}
            onOpen={() => void openActiveWorkOrder(conflict)}
            notify={showAccurateNotice}
          />
        );
      })()}

      {/* ===== Form penyelesaian pekerjaan ===== */}
      {completionWO && (
        <CompletionDialog
          wo={completionWO}
          form={completionForm}
          error={completionError}
          busy={isCompletingWO}
          onBillingTreatmentChange={changeCompletionBillingTreatment}
          onFormChange={changeCompletionForm}
          onClose={closeCompletionModal}
          onSubmit={() => void completeWorkOrder()}
        />
      )}

      {/* ===== Edit Catatan WO ===== */}
      {workResultEditor && (
        <WorkResultEditorDialog
          wo={workResultEditor}
          complaint={workComplaintText}
          result={workResultText}
          busy={isSavingWorkResult}
          onComplaintChange={setWorkComplaintText}
          onResultChange={setWorkResultText}
          onClose={closeWorkResultEditor}
          onSave={() => void saveWorkResult()}
        />
      )}

      {technicianPickOpen && <TechnicianPickDialog technicians={eligibleTechnicians} onPick={pickTechnicianAndStart} onClose={() => setTechnicianPickOpen(false)} />}

      {/* ===== Konfirmasi ubah status WO ===== */}
      {statusDialog && (
        <StatusChangeDialog
          wo={statusDialog.wo}
          next={statusDialog.next}
          lostSalesReasons={(data.settings.lostSalesReasonTemplates || DEFAULT_LOST_SALES_REASONS).filter(reason => reason.isActive)}
          currentStatusBadge={<span className={`rounded px-2 py-0.5 text-xs font-semibold ${isTransferredWorkOrder(statusDialog.wo) ? 'bg-violet-100 text-violet-800' : statusColors[statusDialog.wo.status]}`}>{workOrderDocumentStatus(statusDialog.wo)}</span>}
          nextStatusBadge={<span className={`rounded px-2 py-0.5 text-xs font-semibold ${statusColors[statusDialog.next]}`}>{statusLabel(statusDialog.next)}</span>}
          estimatedDurationInput={estimatedDurationInput}
          onEstimatedDurationChange={setEstimatedDurationInput}
          isChangingStatus={isChangingStatus}
          onClose={() => setStatusDialog(null)}
          onConfirm={reason => void confirmStatusChange(reason)}
        />
      )}

      {/* ===== Lanjutkan Pengecekan di Cabang Ini ===== */}
      {continueWO && (
        <ContinueWorkOrderDialog
          wo={continueWO}
          sourceBranchName={data.branches.find(b => b.id === continueWO.branchId)?.name}
          targetBranchName={data.branches.find(b => b.id === activeBranchId)?.name}
          onClose={() => setContinueWO(null)}
          onSubmit={submitContinue}
        />
      )}

      {showComplaintEditor && (
        <ComplaintTemplateEditor
          templates={complaintTemplates}
          onSave={saveComplaintTemplates}
          onClose={() => setShowComplaintEditor(false)}
          notify={showAccurateNotice}
          confirm={askAccurateConfirmation}
        />
      )}

      {/* Editor rincian layanan: pola Accurate, dipakai sama di desktop dan HP. */}
      {serviceEditor && activeServiceEditorItem && serviceEditorDetails && (
        <ServiceEditorDialog
          code={serviceItemCode(activeServiceEditorItem)}
          receiptName={serviceReceiptName(activeServiceEditorItem)}
          master={activeServiceEditorMaster}
          details={serviceEditorDetails}
          compatibilityLabel={formatVehicleCompatibility}
          technician={activeServiceEditorTechnician}
          members={activeServiceEditorMembers.map(member => ({ id: member.id, code: serviceItemCode(member), name: serviceReceiptName(member), qty: member.qty }))}
          draft={serviceEditor}
          tab={serviceEditorTab}
          readOnly={serviceEditorReadOnly}
          priceLocked={isGoodwill(formData)}
          onDraftChange={patch => setServiceEditor(previous => previous ? { ...previous, ...patch } : previous)}
          onTabChange={setServiceEditorTab}
          onClose={closeServiceEditor}
          onSave={saveServiceEditor}
          onRemove={removeServiceFromEditor}
        />
      )}

      {/* Rincian barang/jasa dari baris WO */}
      {linkedServiceDetail && (
        <LinkedServiceDetailDialog
          title={`Rincian ${serviceReceiptName(linkedServiceDetail)}`}
          code={serviceItemCode(linkedServiceDetail)}
          name={serviceReceiptName(linkedServiceDetail)}
          qty={linkedServiceDetail.qty}
          unitLabel={linkedServiceMaster?.unit || (linkedServiceMaster?.type === 'Jasa' ? 'JASA' : 'PCS')}
          categoryName={linkedServiceMaster?.categoryName || '-'}
          brand={linkedServiceMaster?.brand || 'Tanpa merek'}
          compatibilityText={linkedServiceMaster?.vehicleCompatibilities?.length ? linkedServiceMaster.vehicleCompatibilities.map(formatVehicleCompatibility).join(', ') : 'Belum ditentukan'}
          description={linkedServiceMaster?.description || 'Belum ada keterangan barang.'}
          canOpenMaster={Boolean(linkedServiceMaster)}
          tab={linkedServiceDetailTab}
          onTabChange={setLinkedServiceDetailTab}
          onOpenMaster={() => linkedServiceMaster && window.location.assign(`/items?view=${encodeURIComponent(linkedServiceMaster.id)}`)}
          onClose={() => setLinkedServiceDetail(null)}
        />
      )}

      {/* Quick Add Item Modal */}
      {showQuickAddItem && (
        <QuickAddItemDialog
          form={quickItemForm}
          onChange={setQuickItemForm}
          categories={data.itemCategories.filter(c => c.isActive)}
          onClose={() => setShowQuickAddItem(false)}
          onSubmit={handleQuickAddItem}
          uppercaseName={isItemNameUpper(data.settings)}
        />
      )}
    </div>
    </div>
  );
}
