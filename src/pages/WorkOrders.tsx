import { useState, useMemo, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, Edit, Trash2, Wrench, X, Save, FileText, CheckCircle2, Receipt, User, Car, ArrowLeftRight, Building2, CalendarClock, Star, ListPlus, CalendarDays, Eye, Copy, MessageCircle, RefreshCw, Settings2, Lightbulb, Clock3, GitBranch, AlertTriangle, CircleAlert, Undo2, LockKeyhole, Download, Printer, Filter, ClipboardList } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { BillingTreatment, Customer, Vehicle, WorkOrder, WorkOrderService } from '../types';
import BillingTreatmentSelect from '../components/BillingTreatmentSelect';
import { isGoodwill, validBillingTotal, invoiceStatusLabel } from '../lib/billingTreatment';
import { printSalesDocument } from '../lib/salesInvoicePrint';
import CustomerPicker from '../components/CustomerPicker';
import VehiclePicker from '../components/VehiclePicker';
import WorkOrderPaidStamp from '../components/WorkOrderPaidStamp';
import { localDateKey } from '../lib/date';
import { api } from '../lib/apiClient';
import ItemSearchOption from '../components/ItemSearchOption';
import { childTabClass, ui } from '../components/ui/interfaceStandards';
import { DEFAULT_COMPLAINT_TEMPLATES, DEFAULT_LOST_SALES_REASONS } from '../lib/workOrderRules';
import IndonesianDateInput from '../components/IndonesianDateInput';
import ComplaintMultiSelect from '../components/ComplaintMultiSelect';
import AccurateDocumentSideTabs, { type AccurateDocumentTab } from '../components/AccurateDocumentSideTabs';
import AccurateFormActionRail from '../components/AccurateFormActionRail';
import AccurateNotificationDialog from '../components/AccurateNotificationDialog';
import ActiveFilterResetButton from '../components/ActiveFilterResetButton';
import { ConfigurableTableHeaderCell, useConfigurableTable } from '../components/ConfigurableTable';
import { useAccurateDocumentCanvas } from '../lib/useAccurateDocumentCanvas';
import { buildWorkOrderAttentionItems, WORK_ORDER_ATTENTION_LABELS, type WorkOrderAttentionKind } from '../lib/workOrderAttention';
import { isLostSalesStatus, isTransferredWorkOrder, workOrderDocumentStatus, workOrderStatusLabel } from '../lib/workOrderStatus';
import { timelineStageFromReason } from '../lib/workOrderTimeline';
import { canReuseEstimateService } from '../lib/workOrderEstimate';
import { formatVehicleCompatibility } from '../components/VehicleCompatibilityPicker';
import { compatibilityBadgeForRank, compareCompatibilityRanks, rankItemVehicleCompatibility } from '../lib/vehicleCompatibility';
import { useMinuteClock } from '../hooks/useMinuteClock';

// Layanan yang sering digunakan akan diambil otomatis dari Master Barang & Jasa (Type: Jasa / Group)

const COMPLAINT_TEMPLATE_KEY = 'dokterac_complaint_templates';
const COMPLAINT_TEMPLATE_VERSION_KEY = 'dokterac_complaint_templates_version';
const COMPLAINT_TEMPLATE_VERSION = '2';
const DEFAULT_WORK_ORDER_DOCUMENT_TAB: AccurateDocumentTab = 'details';
const renderWorkOrderEventTitle = (event: { title: string; linkedWoId?: string }) => event.linkedWoId
  ? <a href={`/workorders?view=${encodeURIComponent(event.linkedWoId)}`} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">{event.title}</a>
  : event.title;

// Kontrak UI WO ini disengaja: tampilan WO baru, buka, dan edit memakai satu
// kanvas baku. Ubah versinya hanya jika perubahan standar WO memang disetujui.
const WORK_ORDER_UI_STANDARD_VERSION = 'wo-canonical-2026-08-29';
const DELETABLE_WORK_ORDER_STATUSES = ['Register', 'Selesai', 'Closed'] as const;
const isDeletableWorkOrderStatus = (status: string) => (DELETABLE_WORK_ORDER_STATUSES as readonly string[]).includes(status);
const WO_ENTRY_GUIDANCE_ISSUES = ['Pelanggan harus diisi', 'Kendaraan harus diisi', 'Keluhan pelanggan harus diisi'] as const;
const DEFAULT_PENDING_REASONS = [
  { id: 'think', label: 'Pikir-pikir', isActive: true },
  { id: 'fund', label: 'Menyiapkan dana', isActive: true },
  { id: 'schedule', label: 'Menunggu jadwal', isActive: true },
  { id: 'other', label: 'Lainnya', isActive: true },
];
const COMPLETION_NOTE_TEMPLATES = [
  'Pekerjaan selesai, AC kembali dingin dan berfungsi normal.',
  'Pekerjaan selesai dan sudah diuji bersama pelanggan.',
  'Pekerjaan selesai, pelanggan menyetujui hasil pengerjaan.',
];
const OPERATIONAL_TIMELINE_STAGES = {
  diagnosis: { title: 'Diagnosa', tone: 'bg-orange-500' },
  approval: { title: 'Tunggu Persetujuan', tone: 'bg-amber-500' },
  parts: { title: 'Tunggu Parts', tone: 'bg-violet-600' },
  working: { title: 'Dikerjakan', tone: 'bg-blue-600' },
} as const;
const formatPaymentInput = (value: number) => value ? value.toLocaleString('id-ID') : '';
const parsePaymentInput = (value: string) => Number(value.replace(/\D/g, '')) || 0;
const localTimeKey = (date = new Date()) =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
const formatAuditTime = (value?: string) => {
  if (!value) return '-';
  const parsed = new Date(value.includes('T') ? value : value.replace(' ', 'T'));
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(parsed);
};
const formatBusinessDate = (value?: string) => {
  if (!value) return '-';
  const parsed = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(parsed);
};
const formatPlateNumber = (value?: string) => {
  const normalized = String(value || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (!normalized) return '-';
  const match = normalized.match(/^([A-Z]{1,2})(\d{1,4})([A-Z]{0,3})$/);
  if (!match) return String(value || '').trim().toUpperCase();
  return [match[1], match[2], match[3]].filter(Boolean).join(' ');
};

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

const WorkOrderEstimateAmount = ({ amount, isLostSales }: { amount: number; isLostSales: boolean }) => (
  <span className="inline-flex flex-col items-end leading-tight">
    <span className={`font-bold ${isLostSales ? 'text-gray-400 line-through decoration-gray-400 decoration-1' : 'text-gray-900'}`}>
      Rp {amount.toLocaleString('id-ID')}
    </span>
    {isLostSales && <span className="mt-0.5 text-[9px] font-medium uppercase tracking-wide text-gray-400">Estimasi Lost Sales</span>}
  </span>
);

const WorkOrderCustomerVehicleIdentity = ({
  customerName,
  phone,
  plateNumber,
  vehicleInfo,
  driverName,
  driverPhone,
  className = '',
}: {
  customerName: string;
  phone: string;
  plateNumber: string;
  vehicleInfo: string;
  driverName?: string;
  driverPhone?: string;
  className?: string;
}) => (
  <span className={`block min-w-0 ${className}`}>
    <span className="flex min-w-0 items-baseline gap-1.5 text-sm font-bold text-gray-900">
      <span className="truncate">{customerName}</span><span aria-hidden="true" className="text-gray-400">—</span><span className="flex-shrink-0 font-mono">{formatPlateNumber(plateNumber)}</span>
    </span>
    <span className="mt-0.5 flex min-w-0 items-baseline gap-1.5 text-xs text-gray-600">
      <span className="truncate">{phone || '-'}</span><span aria-hidden="true" className="text-gray-300">—</span><span className="truncate text-gray-500">{vehicleInfo.replace(/\s+-\s+/g, ' · ')}</span>
    </span>
    {driverName && <span className="mt-0.5 block truncate text-xs font-medium text-amber-700">Dibawa oleh: {driverName}{driverPhone ? ` · ${driverPhone}` : ''}</span>}
  </span>
);

type WorkOrderColumnKey = 'number' | 'date' | 'customer' | 'services' | 'total' | 'attention' | 'createdBy' | 'actions';
const WORK_ORDER_COLUMNS: Array<{ key: WorkOrderColumnKey; label: string; locked?: boolean }> = [
  { key: 'number', label: 'No. WO / Status / Cabang', locked: true },
  { key: 'date', label: 'Tanggal', locked: true },
  { key: 'attention', label: 'Perhatian', locked: true },
  { key: 'customer', label: 'Pelanggan / Kendaraan' },
  { key: 'services', label: 'Layanan' },
  { key: 'total', label: 'Total' },
  { key: 'createdBy', label: 'Dibuat Oleh' },
  { key: 'actions', label: 'Aksi', locked: true },
];
const DEFAULT_WORK_ORDER_COLUMNS = WORK_ORDER_COLUMNS.map(column => column.key);
const WORK_ORDER_SORTABLE_COLUMNS: WorkOrderColumnKey[] = ['number', 'date', 'customer', 'total', 'createdBy', 'attention'];
const WORK_ORDER_COLUMN_WIDTHS: Record<WorkOrderColumnKey, number> = {
  number: 190,
  date: 155,
  customer: 330,
  services: 260,
  total: 150,
  attention: 180,
  createdBy: 165,
  actions: 150,
};
type WorkOrderPeriod = 'all' | 'today' | '7days' | 'thisMonth' | 'lastMonth' | 'custom';
type WorkOrderFinancialTimeline = {
  woId: string;
  invoice: null | { id: string; invoiceNumber: string; date: string; total: number; payment: number; status: string; billingTreatment?: BillingTreatment; createdAt?: string; updatedAt?: string };
  payments: Array<{ id: string; paymentNumber: string; date: string; amount: number; paymentMethod: string; accountName?: string; createdByName?: string; createdAt?: string }>;
  paymentAudits: Array<{ id: string; paymentNumber: string; action: string; reason?: string; amount: number; paymentMethod?: string; accountName?: string; userName?: string; createdAt?: string }>;
  canViewPayments: boolean;
};
const EMPTY_FINANCIAL_TIMELINE: WorkOrderFinancialTimeline = { woId: '', invoice: null, payments: [], paymentAudits: [], canViewPayments: false };
type WorkOrderEditorGuardWindow = Window & {
  __dracRequestCloseWorkOrderEditor?: () => Promise<boolean>;
};

export default function WorkOrders() {
  const attentionNow = useMinuteClock();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    data,
    addWorkOrder, updateWorkOrder, deleteWorkOrder,
    continueWorkOrder, findActiveWoByPlate, changeWorkOrderStatus,
    createInvoiceFromWO, addItem,
    currentUser, currentBranchId, resolveBranchId, hasPermission, generateDocumentNumber, updateSettings, refreshData, isLoading, isDemoMode,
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
  const [statusDialog, setStatusDialog] = useState<{ wo: WorkOrder; next: WorkOrder['status'] } | null>(null);
  const [estimatedDurationInput, setEstimatedDurationInput] = useState('');
  const [isChangingStatus, setIsChangingStatus] = useState(false);
  const [completionWO, setCompletionWO] = useState<WorkOrder | null>(null);
  const [completionForm, setCompletionForm] = useState({ temperature: '', lp: '', hp: '', note: '' });
  const [completionError, setCompletionError] = useState('');
  const [isCompletingWO, setIsCompletingWO] = useState(false);
  const [workResultEditor, setWorkResultEditor] = useState<WorkOrder | null>(null);
  const [workComplaintText, setWorkComplaintText] = useState('');
  const [workResultText, setWorkResultText] = useState('');
  const [isSavingWorkResult, setIsSavingWorkResult] = useState(false);
  const [statusReason, setStatusReason] = useState('');
  const [cancelStep, setCancelStep] = useState<1 | 2>(1);
  const [cancelReasonChoice, setCancelReasonChoice] = useState('');
  const [cancelReasonNotes, setCancelReasonNotes] = useState('');
  const [showPendingTemplateEditor, setShowPendingTemplateEditor] = useState(false);
  const [pendingTemplateDraft, setPendingTemplateDraft] = useState(
    data.settings.pendingReasonTemplates || DEFAULT_PENDING_REASONS
  );
  const [newPendingTemplate, setNewPendingTemplate] = useState('');
  const [savingPendingTemplates, setSavingPendingTemplates] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterAttention, setFilterAttention] = useState<'all' | 'attention' | 'overdue' | WorkOrderAttentionKind>('all');
  const [periodFilter, setPeriodFilter] = useState<WorkOrderPeriod>('all');
  // State lama dipertahankan sementara agar tampilan mobile lama tetap kompatibel.
  const [todayOnly, setTodayOnly] = useState(false);
  const [activeBranchOnly, setActiveBranchOnly] = useState(true);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilterPanel, setShowFilterPanel] = useState(false);
  const [showColumnPicker, setShowColumnPicker] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<WorkOrderColumnKey[]>(DEFAULT_WORK_ORDER_COLUMNS);
  const [invoiceWO, setInvoiceWO] = useState<WorkOrder | null>(null);
  const [invoiceItemWarehouses, setInvoiceItemWarehouses] = useState<Record<string, string>>({});
  const [invoiceStockError, setInvoiceStockError] = useState('');
  const [invoiceCashPayment, setInvoiceCashPayment] = useState(0);
  const [invoiceTransferPayment, setInvoiceTransferPayment] = useState(0);
  const invoicePayment = invoiceCashPayment + invoiceTransferPayment;
  const [invoiceDate, setInvoiceDate] = useState(localDateKey());
  const [invoicePaymentDate, setInvoicePaymentDate] = useState(localDateKey());
  const [invoiceDateUnlocked, setInvoiceDateUnlocked] = useState(false);
  const [invoicePaymentDateUnlocked, setInvoicePaymentDateUnlocked] = useState(false);
  const [invoiceBackdateReason, setInvoiceBackdateReason] = useState('');
  const [invoiceManualReceiptNumber, setInvoiceManualReceiptNumber] = useState('');
  const [woDateUnlocked, setWoDateUnlocked] = useState(false);
  const [woBackdateReason, setWoBackdateReason] = useState('');
  const [isCreatingInvoice, setIsCreatingInvoice] = useState(false);
  const invoiceWarehouses = useMemo(() => invoiceWO ? data.warehouses.filter(warehouse => warehouse.branchId === invoiceWO.branchId && warehouse.isActive && warehouse.isSellable && !warehouse.isSystem) : [], [data.warehouses, invoiceWO]);
  const invoiceStockLines = useMemo(() => (invoiceWO?.services || []).flatMap(service => { const item = data.items.find(candidate => candidate.id === service.itemId); return item?.type === 'Persediaan' ? [{ service, item, warehouseId: invoiceItemWarehouses[service.id] || '' }] : []; }), [data.items, invoiceItemWarehouses, invoiceWO]);
  const invoiceStockRequirements = useMemo(() => { const groups = new Map<string, { itemId:string;code:string;name:string;unit:string;warehouseId:string;required:number;available:number }>(); for (const line of invoiceStockLines) { const key=`${line.item.id}|${line.warehouseId}`; const current=groups.get(key); if(current){current.required+=line.service.qty;continue} const available=line.warehouseId?(data.warehouseStocks.find(stock=>stock.warehouseId===line.warehouseId&&stock.itemId===line.item.id)?.quantity||0):0; groups.set(key,{itemId:line.item.id,code:line.item.code,name:line.item.name,unit:line.item.unit,warehouseId:line.warehouseId,required:line.service.qty,available}); } return [...groups.values()]; }, [data.warehouseStocks, invoiceStockLines]);
  const invoiceHasStockShortage = invoiceStockRequirements.some(requirement => !requirement.warehouseId || requirement.available < requirement.required);
  const [detailWO, setDetailWO] = useState<WorkOrder | null>(null);
  const [linkedServiceDetail, setLinkedServiceDetail] = useState<WorkOrderService | null>(null);
  const [linkedServiceDetailTab, setLinkedServiceDetailTab] = useState<'detail' | 'info' | 'defer'>('detail');
  const [detailTabIds, setDetailTabIds] = useState<string[]>([]);
  const [financialTimeline, setFinancialTimeline] = useState<WorkOrderFinancialTimeline>(EMPTY_FINANCIAL_TIMELINE);
  const [financialTimelineLoading, setFinancialTimelineLoading] = useState(false);
  const [lostSalesFollowUp, setLostSalesFollowUp] = useState<WorkOrder | null>(null);
  const [isFollowingUpLostSales, setIsFollowingUpLostSales] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [processingIssues, setProcessingIssues] = useState<string[]>([]);
  const [accurateDialog, setAccurateDialog] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    destructive?: boolean;
  } | null>(null);
  const accurateDialogResolver = useRef<((confirmed: boolean) => void) | null>(null);
  const [accuratePrompt, setAccuratePrompt] = useState<{
    title: string;
    message: string;
    label: string;
    value: string;
    placeholder?: string;
    confirmLabel?: string;
  } | null>(null);
  const accuratePromptResolver = useRef<((value: string | null) => void) | null>(null);
  const [deleteDialogWO, setDeleteDialogWO] = useState<WorkOrder | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<{ title: string; message: string } | null>(null);
  const [isDeletingWO, setIsDeletingWO] = useState(false);
  const [showQuickContact, setShowQuickContact] = useState(false);
  const [quickContactSaving, setQuickContactSaving] = useState(false);
  const [quickContactDeletingId, setQuickContactDeletingId] = useState('');
  const [customerVehicleCorrectionUnlocked, setCustomerVehicleCorrectionUnlocked] = useState(false);
  const [showCustomerVehicleCorrectionForm, setShowCustomerVehicleCorrectionForm] = useState(false);
  const [customerVehicleCorrectionReason, setCustomerVehicleCorrectionReason] = useState('');
  const [quickContact, setQuickContact] = useState({ name: '', phone: '', description: '' });

  const showAccurateNotice = (message: string, title = 'Terjadi Permasalahan pada Pemrosesan') => {
    accurateDialogResolver.current?.(false);
    accurateDialogResolver.current = null;
    setAccurateDialog({ title, message, confirmLabel: 'OK' });
  };

  const askAccurateConfirmation = (options: {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    destructive?: boolean;
  }) => new Promise<boolean>((resolve) => {
    accurateDialogResolver.current?.(false);
    accurateDialogResolver.current = resolve;
    setAccurateDialog({
      ...options,
      confirmLabel: options.confirmLabel || 'OK',
      cancelLabel: options.cancelLabel || 'Batal',
    });
  });

  const respondToAccurateDialog = (confirmed: boolean) => {
    const resolve = accurateDialogResolver.current;
    accurateDialogResolver.current = null;
    setAccurateDialog(null);
    resolve?.(confirmed);
  };

  const askAccurateText = (options: {
    title: string;
    message: string;
    label: string;
    initialValue?: string;
    placeholder?: string;
    confirmLabel?: string;
  }) => new Promise<string | null>((resolve) => {
    accuratePromptResolver.current?.(null);
    accuratePromptResolver.current = resolve;
    setAccuratePrompt({ ...options, value: options.initialValue || '' });
  });

  const respondToAccuratePrompt = (confirmed: boolean) => {
    const resolve = accuratePromptResolver.current;
    const value = confirmed ? accuratePrompt?.value.trim() || null : null;
    accuratePromptResolver.current = null;
    setAccuratePrompt(null);
    resolve?.(value);
  };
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
  const [newComplaintTemplate, setNewComplaintTemplate] = useState('');
  const [complaintTemplates, setComplaintTemplates] = useState<string[]>(() => {
    try {
      if (localStorage.getItem(COMPLAINT_TEMPLATE_VERSION_KEY) !== COMPLAINT_TEMPLATE_VERSION) {
        localStorage.setItem(COMPLAINT_TEMPLATE_KEY, JSON.stringify(DEFAULT_COMPLAINT_TEMPLATES));
        localStorage.setItem(COMPLAINT_TEMPLATE_VERSION_KEY, COMPLAINT_TEMPLATE_VERSION);
        return DEFAULT_COMPLAINT_TEMPLATES;
      }
      const saved = localStorage.getItem(COMPLAINT_TEMPLATE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback ke default
    }
    return DEFAULT_COMPLAINT_TEMPLATES;
  });
  const [complaintTemplateDraft, setComplaintTemplateDraft] = useState<string[]>([]);
  const [documentTab, setDocumentTab] = useState<AccurateDocumentTab>(DEFAULT_WORK_ORDER_DOCUMENT_TAB);
  const [infoMobilePane, setInfoMobilePane] = useState<'notes' | 'timeline'>('notes');
  const [workNoteDraft, setWorkNoteDraft] = useState('');
  const [workNoteModalOpen, setWorkNoteModalOpen] = useState(false);
  const [workNoteEntries, setWorkNoteEntries] = useState<Array<{ id: string; at: string; author: string; text: string }>>([]);
  const [isAddingWorkNote, setIsAddingWorkNote] = useState(false);
  const [workNoteError, setWorkNoteError] = useState('');
  useEffect(() => {
    if (!editingWO?.id || isDemoMode) return;
    let active = true;
    void api.get<Array<{ id: string; at: string; author: string; text: string }>>(`work-orders/${encodeURIComponent(editingWO.id)}/notes`)
      .then(result => {
        if (!active) return;
        if (!result?.success) throw new Error(result?.message || 'Riwayat catatan gagal dimuat.');
        const savedNotes = Array.isArray(result.data) ? result.data : [];
        setWorkNoteEntries(previous => [
          ...savedNotes,
          ...previous.filter(entry => !entry.id.startsWith('legacy-')),
          ...previous.filter(entry => entry.id.startsWith('legacy-')),
        ]);
      })
      .catch((error: any) => {
        if (active) setWorkNoteError(error?.message || 'Riwayat catatan gagal dimuat.');
      });
    return () => { active = false; };
  }, [editingWO?.id, isDemoMode]);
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

  const addWorkNote = async () => {
    const note = workNoteDraft.trim();
    if (!note || !editingWO || isAddingWorkNote) return;
    setIsAddingWorkNote(true);
    setWorkNoteError('');
    try {
      let entry: { id: string; at: string; author: string; text: string };
      if (isDemoMode) {
        entry = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          author: currentUser?.name || formData.technicianName || 'Teknisi',
          text: note,
        };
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

  const requireEditableWorkOrder = (wo: WorkOrder) => {
    if (canEditWorkOrderInActiveBranch(wo)) return true;
    showAccurateNotice(wo.invoiceId && !hasPermission('invoice:edit')
      ? 'WO sudah memiliki faktur. Koreksi WO berfaktur memerlukan hak Edit Faktur.'
      : 'Pilih cabang aktif yang sesuai dan pastikan Anda memiliki hak Edit WO.');
    return false;
  };

  const handleActionMenuToggle = (event: React.SyntheticEvent<HTMLDetailsElement>) => {
    const currentMenu = event.currentTarget;
    if (!currentMenu.open) return;
    document.querySelectorAll<HTMLDetailsElement>('details[data-wo-action-menu][open]').forEach(menu => {
      if (menu !== currentMenu) menu.open = false;
    });
  };

  const handleActionMenuBlur = (event: React.FocusEvent<HTMLDetailsElement>) => {
    const nextTarget = event.relatedTarget as Node | null;
    if (!nextTarget || !event.currentTarget.contains(nextTarget)) {
      event.currentTarget.open = false;
    }
  };

  const handleActionMenuKeyDown = (event: React.KeyboardEvent<HTMLDetailsElement>) => {
    if (event.key !== 'Escape') return;
    event.currentTarget.open = false;
    event.currentTarget.querySelector<HTMLElement>('summary')?.focus();
  };

  const closeActionMenuAfterChoice = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!(event.target as HTMLElement).closest('button')) return;
    const menu = event.currentTarget.closest('details') as HTMLDetailsElement | null;
    if (menu) menu.open = false;
  };

  useEffect(() => {
    const closeMenusFromOutsideClick = (event: PointerEvent) => {
      const target = event.target as Node | null;
      document.querySelectorAll<HTMLDetailsElement>('details[data-wo-action-menu][open]').forEach(menu => {
        if (!target || !menu.contains(target)) menu.open = false;
      });
    };
    document.addEventListener('pointerdown', closeMenusFromOutsideClick);
    return () => document.removeEventListener('pointerdown', closeMenusFromOutsideClick);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timelineTarget = detailWO || (documentTab === 'payment' || documentTab === 'info' ? editingWO : null);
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
  }, [detailWO?.id, documentTab, editingWO?.id]);

  const workOrderColumnStorageKey = `dokterac_wo_columns_${currentUser?.id || currentUser?.username || 'default'}`;
  const workOrderLayoutStorageKey = `${workOrderColumnStorageKey}_layout_v1`;
  const workOrderTable = useConfigurableTable<WorkOrderColumnKey>({
    storageKey: workOrderLayoutStorageKey,
    defaultOrder: DEFAULT_WORK_ORDER_COLUMNS,
    defaultWidths: WORK_ORDER_COLUMN_WIDTHS,
    sortableKeys: WORK_ORDER_SORTABLE_COLUMNS,
    fixedRightKeys: ['actions'],
  });
  useEffect(() => {
    try {
      const saved = localStorage.getItem(workOrderColumnStorageKey);
      if (!saved) {
        setVisibleColumns(DEFAULT_WORK_ORDER_COLUMNS);
        return;
      }
      const parsed = JSON.parse(saved) as WorkOrderColumnKey[];
      const valid = parsed.filter(key => WORK_ORDER_COLUMNS.some(column => column.key === key));
      setVisibleColumns(Array.from(new Set<WorkOrderColumnKey>(['number', 'date', ...valid, 'attention', 'actions'])));
    } catch {
      setVisibleColumns(DEFAULT_WORK_ORDER_COLUMNS);
    }
  }, [workOrderColumnStorageKey]);

  const isColumnVisible = (key: WorkOrderColumnKey) => visibleColumns.includes(key);
  const updateVisibleColumns = (columns: WorkOrderColumnKey[]) => {
    const next = Array.from(new Set<WorkOrderColumnKey>(['number', 'date', ...columns, 'attention', 'actions']));
    setVisibleColumns(next);
    localStorage.setItem(workOrderColumnStorageKey, JSON.stringify(next));
  };
  const toggleColumn = (key: WorkOrderColumnKey) => {
    const config = WORK_ORDER_COLUMNS.find(column => column.key === key);
    if (config?.locked) return;
    updateVisibleColumns(isColumnVisible(key)
      ? visibleColumns.filter(column => column !== key)
      : [...visibleColumns, key]);
  };

  const [formData, setFormData] = useState({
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

  useEffect(() => {
    setPendingTemplateDraft(data.settings.pendingReasonTemplates || DEFAULT_PENDING_REASONS);
  }, [data.settings.pendingReasonTemplates]);

  const savePendingTemplates = async () => {
    const cleaned = pendingTemplateDraft
      .map(template => ({ ...template, label: template.label.trim() }))
      .filter(template => template.label);
    if (cleaned.length === 0) {
      showAccurateNotice('Minimal satu template alasan harus tersedia.');
      return;
    }
    setSavingPendingTemplates(true);
    try {
      await updateSettings({ ...data.settings, pendingReasonTemplates: cleaned });
      setShowPendingTemplateEditor(false);
    } catch (error: any) {
      showAccurateNotice(error?.message || 'Gagal menyimpan template alasan.');
    } finally {
      setSavingPendingTemplates(false);
    }
  };

  const movePendingTemplate = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= pendingTemplateDraft.length) return;
    setPendingTemplateDraft(current => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const saveComplaintTemplates = (next: string[]) => {
    const cleaned = [...new Set(next.map(t => t.trim()).filter(Boolean))];
    setComplaintTemplates(cleaned);
    localStorage.setItem(COMPLAINT_TEMPLATE_KEY, JSON.stringify(cleaned));
    localStorage.setItem(COMPLAINT_TEMPLATE_VERSION_KEY, COMPLAINT_TEMPLATE_VERSION);
  };

  const addComplaintTemplate = () => {
    const value = newComplaintTemplate.trim();
    if (!value) return;
    const exists = complaintTemplateDraft.some(t => t.trim().toLowerCase() === value.toLowerCase());
    if (exists) {
      showAccurateNotice(`Template "${value}" sudah ada.`);
      return;
    }
    setComplaintTemplateDraft(current => [...current, value]);
    setNewComplaintTemplate('');
  };

  const updateComplaintTemplate = (index: number, value: string) => {
    setComplaintTemplateDraft(current => current.map((template, currentIndex) => currentIndex === index ? value : template));
  };

  const deleteComplaintTemplate = (index: number) => {
    setComplaintTemplateDraft(current => current.filter((_, currentIndex) => currentIndex !== index));
  };

  const resetComplaintTemplates = async () => {
    if (await askAccurateConfirmation({
      title: 'Kembalikan Template Keluhan',
      message: 'Kembalikan daftar keluhan ke template bawaan? Perubahan template yang belum disimpan akan diganti.',
      confirmLabel: 'Kembalikan',
      cancelLabel: 'Batal',
    })) {
      setComplaintTemplateDraft([...DEFAULT_COMPLAINT_TEMPLATES]);
    }
  };

  const openComplaintEditor = () => {
    setComplaintTemplateDraft([...complaintTemplates]);
    setNewComplaintTemplate('');
    setShowComplaintEditor(true);
  };

  const finishComplaintEditor = () => {
    const cleaned = complaintTemplateDraft.map(template => template.trim()).filter(Boolean);
    saveComplaintTemplates(cleaned.length > 0 ? cleaned : DEFAULT_COMPLAINT_TEMPLATES);
    setShowComplaintEditor(false);
  };

  const [showServiceForm, setShowServiceForm] = useState(true);
  const [serviceSearch, setServiceSearch] = useState('');
  const [serviceSearchFocused, setServiceSearchFocused] = useState(false);
  const [isServiceSearching, setIsServiceSearching] = useState(false);
  const [showQuickServices, setShowQuickServices] = useState(false);
  const quickServicesRef = useRef<HTMLDivElement | null>(null);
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
  const isPackageMemberService = (service: WorkOrderService) => (
    service.name.startsWith('   -') || /^Isi dari paket:/i.test(service.description || '')
  );
  const cleanPackageLabel = (value: string) => value.replace(/^(?:\s*\[PAKET\]\s*)+/i, '').trim();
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
  const packageMembersAfterService = (services: WorkOrderService[], index: number) => {
    const members: WorkOrderService[] = [];
    for (let cursor = index + 1; cursor < services.length && isPackageMemberService(services[cursor]); cursor += 1) {
      members.push(services[cursor]);
    }
    return members;
  };

  // Quick-add Item modal state
  const [showQuickAddItem, setShowQuickAddItem] = useState(false);
  const [quickItemForm, setQuickItemForm] = useState({
    name: '',
    type: 'Jasa' as 'Persediaan' | 'Jasa' | 'Non Persediaan',
    unit: 'JASA',
    sellingPrice: 0,
    categoryId: '',
  });

  useEffect(() => {
    if (!serviceSearch.trim()) {
      setIsServiceSearching(false);
      return;
    }
    setIsServiceSearching(true);
    const timer = window.setTimeout(() => setIsServiceSearching(false), 180);
    return () => window.clearTimeout(timer);
  }, [serviceSearch]);

  useEffect(() => {
    if (!showQuickServices) return;
    const closeWhenFocusLeaves = (event: PointerEvent | FocusEvent) => {
      const target = event.target;
      if (target instanceof Node && !quickServicesRef.current?.contains(target)) {
        setShowQuickServices(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowQuickServices(false);
    };
    document.addEventListener('pointerdown', closeWhenFocusLeaves);
    document.addEventListener('focusin', closeWhenFocusLeaves);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeWhenFocusLeaves);
      document.removeEventListener('focusin', closeWhenFocusLeaves);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [showQuickServices]);

  const toggleQuickServices = () => {
    setShowQuickServices(previous => !previous);
  };
  const orderedVisibleWorkOrderColumns = (workOrderTable.isDesktop ? workOrderTable.order : DEFAULT_WORK_ORDER_COLUMNS).filter(isColumnVisible);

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
      name: quickItemForm.name.toUpperCase(),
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
  const selectedCustomerPeople = data.customerPeople.filter(person => person.customerId === formData.customerRefId && person.isActive);
  const primaryContact = selectedCustomerPeople.find(person => person.id === selectedCustomer?.primaryContactId);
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

  const selectVisitContact = (personId: string) => {
    const person = selectedCustomerPeople.find(item => item.id === personId);
    setFormData(previous => ({
      ...previous,
      driverContactId: person?.id || '',
      driverName: person?.name || '',
      driverPhone: person?.phone || '',
    }));
  };

  const saveQuickContact = async () => {
    if (!formData.customerRefId || !quickContact.name.trim()) return;
    setQuickContactSaving(true);
    const result = await api.create('customer-people', {
      customerId: formData.customerRefId,
      name: quickContact.name.trim().toUpperCase(),
      phone: quickContact.phone.trim(),
      relationshipLabel: quickContact.description.trim(),
      roles: [],
      vehicleAssignments: [],
      isActive: true,
      isPrimaryPic: false,
      isBillingContact: false,
    });
    setQuickContactSaving(false);
    if (!result.success || !result.data) {
      showAccurateNotice(result.message || 'Kontak gagal ditambahkan.');
      return;
    }
    const person = result.data;
    setFormData(previous => ({
      ...previous,
      driverContactId: person.id,
      driverName: person.name,
      driverPhone: person.phone || '',
    }));
    setQuickContact({ name: '', phone: '', description: '' });
    setShowQuickContact(false);
    await refreshData();
  };

  const cancelQuickContact = () => {
    setQuickContact({ name: '', phone: '', description: '' });
    setShowQuickContact(false);
  };

  const deleteQuickContact = async (personId: string) => {
    const person = selectedCustomerPeople.find(item => item.id === personId);
    if (!person || person.id === selectedCustomer?.primaryContactId) return;
    if (!await askAccurateConfirmation({
      title: 'Konfirmasi Penghapusan',
      message: `Hapus kontak ${person.name}?`,
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      destructive: true,
    })) return;
    setQuickContactDeletingId(person.id);
    let result = await api.remove('customer-people', person.id);
    if (!result.success && /digunakan pada WO/i.test(result.message || '')) {
      result = await api.update('customer-people', person.id, {
        customerId: person.customerId,
        name: person.name,
        phone: person.phone,
        email: person.email,
        relationshipLabel: person.relationshipLabel,
        roles: person.roles,
        vehicleAssignments: person.vehicleAssignments,
        isPrimaryPic: false,
        isBillingContact: false,
        isActive: false,
      });
    }
    setQuickContactDeletingId('');
    if (!result.success) {
      showAccurateNotice(result.message || 'Kontak gagal dihapus.');
      return;
    }
    setFormData(previous => ({
      ...previous,
      ...(previous.driverContactId === person.id && { driverContactId: '', driverName: '', driverPhone: '' }),
      ...(previous.approvalContactId === person.id && { approvalContactId: selectedCustomer?.primaryContactId || '' }),
      ...(previous.billingContactId === person.id && { billingContactId: selectedCustomer?.primaryContactId || '' }),
    }));
    await refreshData();
  };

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

  const canViewAllBranches = hasPermission('all_branches');
  const selectedBranchId = currentBranchId === 'ALL'
    ? (currentUser?.branchId || resolveBranchId())
    : currentBranchId;
  const selectedBranch = data.branches.find(branch => branch.id === selectedBranchId);
  const selectedBranchLabel = selectedBranch?.name.replace('CABANG ', '') || 'Cabang Aktif';
  const toLocalDate = (date: Date) => localDateKey(date);
  const todayDate = toLocalDate(attentionNow);
  // Dipakai oleh memo sortir di bawah. Harus diinisialisasi sebelum useMemo
  // dijalankan, terutama ketika konfigurasi sort tersimpan di browser.
  const statusLabel = workOrderStatusLabel;

  const isAllBranchDropdown = currentBranchId === 'ALL';
  const branchScopeLabel = isAllBranchDropdown ? 'Semua Cabang' : selectedBranchLabel;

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

  const periodRange = useMemo(() => {
    const now = new Date();
    if (periodFilter === 'today') return { from: todayDate, to: todayDate };
    if (periodFilter === '7days') {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      return { from: toLocalDate(start), to: todayDate };
    }
    if (periodFilter === 'thisMonth') {
      return { from: toLocalDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: todayDate };
    }
    if (periodFilter === 'lastMonth') {
      return {
        from: toLocalDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        to: toLocalDate(new Date(now.getFullYear(), now.getMonth(), 0)),
      };
    }
    if (periodFilter === 'custom') return { from: dateFrom, to: dateTo || dateFrom };
    return { from: '', to: '' };
  }, [periodFilter, todayDate, dateFrom, dateTo]);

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

  const filteredWOs = useMemo(() => {
    return branchScopedWorkOrders
      .filter((wo) => {
        const workOrderDate = wo.date.slice(0, 10);
        const dateMatch = (!periodRange.from || workOrderDate >= periodRange.from) && (!periodRange.to || workOrderDate <= periodRange.to);
        if (!dateMatch) return false;

        const customer = data.customers.find(item => item.id === wo.customerRefId);
        const normalizeSearch = (value: string) => value.toLocaleLowerCase('id-ID').replace(/[^a-z0-9]/g, '');
        const query = normalizeSearch(searchTerm.trim());
        const primary = customer?.primaryContactId ? activeContactsById.get(customer.primaryContactId) : undefined;
        const searchValues = [
          wo.woNumber,
          wo.customerId,
          wo.customerName,
          customer?.customerCode,
          customer?.name,
          customer?.companyName,
          primary?.name,
          primary?.phone,
          customer?.phone,
          customer?.email,
          wo.driverName,
          wo.driverPhone,
          wo.approvalContactName,
          wo.approvalContactPhone,
          wo.billingContactName,
          wo.billingContactPhone,
          wo.plateNumber,
          wo.vehicleInfo,
        ];
        const matchesSearch = !query || searchValues.some(value => normalizeSearch(String(value || '')).includes(query));
        const matchesStatus = !filterStatus
          || (filterStatus === 'active' && ['Register', 'Proses'].includes(wo.status))
          || (filterStatus === 'inactive' && ['Selesai', 'Closed'].includes(wo.status))
          || wo.status === filterStatus;
        const attention = attentionByWorkOrderId.get(wo.id);
        const matchesAttention = filterAttention === 'all'
          || (filterAttention === 'attention' && Boolean(attention))
          || (filterAttention === 'overdue' && (attention?.kind === 'register' || attention?.kind === 'process'))
          || attention?.kind === filterAttention;
        return matchesSearch && matchesStatus && matchesAttention;
      })
      .sort((a, b) => {
        // Newest first: compare by date desc, then by WO number desc (for same-day records)
        const dateCompare = b.date.localeCompare(a.date);
        if (dateCompare !== 0) return dateCompare;
        return b.woNumber.localeCompare(a.woNumber);
      });
  }, [
    branchScopedWorkOrders,
    data.customers,
    activeContactsById,
    searchTerm,
    filterStatus,
    filterAttention,
    attentionByWorkOrderId,
    periodRange,
  ]);

  const desktopWOs = useMemo(() => {
    if (!workOrderTable.sort) return filteredWOs;
    const { key, direction } = workOrderTable.sort;
    const factor = direction === 'asc' ? 1 : -1;
    const attentionRank = (workOrder: WorkOrder) => {
      const kind = attentionByWorkOrderId.get(workOrder.id)?.kind;
      if (kind === 'register' || kind === 'process') return 2;
      if (kind === 'invoice' || kind === 'payment') return 1;
      return 0;
    };
    return [...filteredWOs].sort((left, right) => {
      let comparison = 0;
      if (key === 'number') comparison = `${left.woNumber}|${statusLabel(left.status)}`.localeCompare(`${right.woNumber}|${statusLabel(right.status)}`, 'id', { numeric: true });
      if (key === 'date') comparison = `${left.date} ${left.transactionTime || ''}`.localeCompare(`${right.date} ${right.transactionTime || ''}`);
      if (key === 'customer') comparison = `${left.customerName}|${left.plateNumber}|${left.vehicleInfo}`.localeCompare(`${right.customerName}|${right.plateNumber}|${right.vehicleInfo}`, 'id', { numeric: true });
      if (key === 'total') comparison = left.total - right.total;
      if (key === 'createdBy') comparison = (left.createdByName || '').localeCompare(right.createdByName || '', 'id');
      if (key === 'attention') comparison = attentionRank(left) - attentionRank(right);
      return comparison * factor || right.date.localeCompare(left.date) || right.woNumber.localeCompare(left.woNumber);
    });
  }, [filteredWOs, workOrderTable.sort, attentionByWorkOrderId]);

  const setWorkOrderFromDate = (value: string) => {
    setPeriodFilter(value ? 'custom' : 'all');
    setDateFrom(value);
    if (!value || (dateTo && dateTo < value)) setDateTo('');
  };
  const setWorkOrderToDate = (value: string) => {
    setPeriodFilter(value || dateFrom ? 'custom' : 'all');
    setDateTo(value);
  };
  const activeFilterCount = Number(Boolean(filterStatus)) + Number(filterAttention !== 'all');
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

  const totalServices = formData.services.reduce((sum, s) => sum + s.price * s.qty, 0);
  const printWorkOrder = (wo: Pick<WorkOrder, 'date' | 'branchId' | 'customerRefId' | 'customerName' | 'plateNumber' | 'vehicleInfo' | 'services' | 'description' | 'total'>
    & Partial<Pick<WorkOrder, 'id' | 'woNumber' | 'invoiceId' | 'invoiceNumber' | 'quotationNote' | 'createdByName'>>, documentTitle: 'Order Kerja' | 'Penawaran' = 'Order Kerja') => {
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
    printWorkOrder({ ...editingWO, ...formData, branchId: infoBranchId, total: totalServices }, 'Penawaran');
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
    setWoBackdateReason('');
    setCustomerVehicleCorrectionUnlocked(false);
    setCustomerVehicleCorrectionReason('');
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
      const legacyNoteAt = wo.updatedAt || wo.createdAt || `${wo.date}T12:00:00`;
      const legacyNoteAuthor = wo.technicianName || wo.createdByName || 'Catatan sebelumnya';
      setWorkNoteEntries([
        ...(wo.notes?.trim() ? [{ id: `legacy-note-${wo.id}`, at: legacyNoteAt, author: legacyNoteAuthor, text: wo.notes.trim() }] : []),
        ...(wo.complaintComment?.trim() ? [{ id: `legacy-comment-${wo.id}`, at: legacyNoteAt, author: legacyNoteAuthor, text: wo.complaintComment.trim() }] : []),
      ]);
      setWorkNoteDraft('');
      setWorkNoteError('');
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
      setWoDateUnlocked(wo.date !== localDateKey());
      setWoBackdateReason(wo.backdateReason || '');
    } else {
      setWorkNoteEntries([]);
      setWorkNoteDraft('');
      setWorkNoteError('');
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
    setTodayOnly(false);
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
        ? 'Perubahan yang belum disimpan akan hilang. Tutup Work Order sekarang?'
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
  useEffect(() => {
    if (!showModal) return undefined;
    const appWindow = window as WorkOrderEditorGuardWindow;
    appWindow.__dracRequestCloseWorkOrderEditor = requestCloseEditor;
    return () => {
      if (appWindow.__dracRequestCloseWorkOrderEditor === requestCloseEditor) {
        delete appWindow.__dracRequestCloseWorkOrderEditor;
      }
    };
  });

  const editorHasUnsavedChanges = showModal && hasUnsavedEditorChanges();
  useEffect(() => {
    if (!editorHasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [editorHasUnsavedChanges]);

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

  const handleDelete = (wo: WorkOrder) => {
    if (wo.invoiceId) {
      setDeleteNotice({
        title: 'WO Tidak Dapat Dihapus',
        message: `WO ${wo.woNumber} sudah terhubung dengan Faktur ${wo.invoiceNumber || '-'}. Hapus pembayaran dan faktur terlebih dahulu.`,
      });
      return;
    }
    if (!isDeletableWorkOrderStatus(wo.status)) {
      setDeleteNotice({
        title: 'WO Tidak Dapat Dihapus',
        message: `WO ${wo.woNumber} berstatus ${workOrderDocumentStatus(wo)} dan tidak dapat dihapus permanen. Gunakan pembatalan atau arsip agar histori tetap tersimpan.`,
      });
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
    setCancelStep(1);
    setCancelReasonChoice('');
    setCancelReasonNotes('');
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
    if (!technicianId) {
      if (!useEditorDraft) handleOpenModal(wo, true);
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

  const canShowProcessMenu = (wo: WorkOrder) => (
    (canEditWorkOrderInActiveBranch(wo) && (
      wo.status === 'Register'
      || wo.status === 'Proses'
      || (wo.status === 'Selesai' && !wo.invoiceId)
      || (wo.status === 'Closed' && !wo.continuedToWoId && hasPermission('wo:create'))
    ))
    || Boolean(wo.invoiceId && (hasPermission('invoice:view') || hasPermission('payment:create')))
  );

  const openCompletionModal = (wo: WorkOrder) => {
    const latestWorkOrder = showModal && editingWO?.id === wo.id
      ? { ...wo, ...formData, total: totalServices }
      : wo;
    if (!requireEditableWorkOrder(latestWorkOrder)) return;
    setCompletionWO(latestWorkOrder);
    setCompletionForm({
      temperature: latestWorkOrder.finalTemperature === undefined || latestWorkOrder.finalTemperature === null ? '' : String(latestWorkOrder.finalTemperature),
      lp: latestWorkOrder.finalLp === undefined || latestWorkOrder.finalLp === null ? '' : String(latestWorkOrder.finalLp),
      hp: latestWorkOrder.finalHp === undefined || latestWorkOrder.finalHp === null ? '' : String(latestWorkOrder.finalHp),
      note: latestWorkOrder.findings?.trim() || '',
    });
    setCompletionError('');
  };

  const closeCompletionModal = () => {
    if (isCompletingWO) return;
    setCompletionWO(null);
    setCompletionError('');
  };

  const completeWorkOrder = async () => {
    if (!completionWO || isCompletingWO) return;
    if (!requireEditableWorkOrder(completionWO)) return;
    if (!completionWO.services.length || !validBillingTotal(completionWO.total, completionWO.billingTreatment)) {
      setCompletionError('Isi rincian pekerjaan. Untuk total Rp0, pilih Gratis / Goodwill.');
      return;
    }
    const measurementValues = [completionForm.temperature, completionForm.lp, completionForm.hp];
    const filledMeasurements = measurementValues.filter(value => value.trim() !== '').length;
    if (filledMeasurements > 0 && filledMeasurements < 3) {
      setCompletionError('Jika mengisi hasil pengukuran, Suhu, LP, dan HP harus diisi lengkap.');
      return;
    }
    if (filledMeasurements === 0 && !completionForm.note.trim()) {
      setCompletionError('Isi Suhu, LP, dan HP secara lengkap atau tuliskan catatan hasil pekerjaan.');
      return;
    }
    const parsedMeasurements = measurementValues.map(value => Number(value.replace(',', '.')));
    if (filledMeasurements === 3 && parsedMeasurements.some(value => !Number.isFinite(value))) {
      setCompletionError('Nilai Suhu, LP, atau HP tidak valid. Gunakan angka, misalnya 8 atau 35.5.');
      return;
    }

    setIsCompletingWO(true);
    setCompletionError('');
    try {
      const now = new Date().toISOString();
      const completed: WorkOrder = {
        ...completionWO,
        status: 'Selesai',
        finalTemperature: filledMeasurements === 3 ? parsedMeasurements[0] : completionWO.finalTemperature,
        finalLp: filledMeasurements === 3 ? parsedMeasurements[1] : completionWO.finalLp,
        finalHp: filledMeasurements === 3 ? parsedMeasurements[2] : completionWO.finalHp,
        findings: completionForm.note.trim() || completionWO.findings,
        statusLog: [
          ...(completionWO.statusLog || []),
          {
            from: completionWO.status,
            to: 'Selesai',
            at: now,
            byUserId: currentUser?.id || '-',
            byUserName: currentUser?.name || 'System',
            reason: 'Pekerjaan selesai dan hasil akhir dicatat.',
          },
        ],
      };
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
      setCancelStep(1);
      setCancelReasonChoice('');
      setCancelReasonNotes('');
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
      setCancelStep(1);
      setCancelReasonChoice('');
      setCancelReasonNotes('');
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
        setCancelStep(1);
        setCancelReasonChoice('');
        setCancelReasonNotes('');
        await handleSubmit();
        return;
      }
      const estimatedDurationMinutes = next === 'Proses' ? Math.round(Number(estimatedDurationInput) * 60) : undefined;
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
      setCancelStep(1);
      setCancelReasonChoice('');
      setCancelReasonNotes('');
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

  const handleCreateInvoice = async () => {
    if (invoiceWO && !isCreatingInvoice) {
      setInvoiceStockError('');
      const normalizedManualReceiptNumber = invoiceManualReceiptNumber.trim().toUpperCase();
      const duplicateManualReceipt = normalizedManualReceiptNumber && data.invoices.find(invoice => invoice.manualReceiptNumber?.trim().toUpperCase() === normalizedManualReceiptNumber);
      if (duplicateManualReceipt) {
        setInvoiceStockError(`No. Nota Fisik ${normalizedManualReceiptNumber} sudah dipakai pada Faktur ${duplicateManualReceipt.invoiceNumber}.`);
        return;
      }
      const today = localDateKey();
      if (invoiceDate > today || (invoicePayment > 0 && invoicePaymentDate > today)) {
        showAccurateNotice('Tanggal transaksi tidak boleh melewati hari ini.');
        return;
      }
      if (invoicePayment > 0 && invoicePaymentDate < invoiceDate) {
        showAccurateNotice('Tanggal pembayaran tidak boleh sebelum tanggal faktur.');
        return;
      }
      if (data.settings.security.requireBackdateReason !== false && (invoiceDate < today || (invoicePayment > 0 && invoicePaymentDate < today)) && !invoiceBackdateReason.trim()) {
        showAccurateNotice('Alasan tanggal mundur wajib diisi.');
        return;
      }
      if (invoicePayment > invoiceWO.total) {
        const difference = invoicePayment - invoiceWO.total;
        showAccurateNotice(`Pembayaran melebihi tagihan Rp ${difference.toLocaleString('id-ID')}. Kurangi nominal Tunai atau Transfer.`);
        return;
      }
      if (invoiceStockLines.some(line=>!line.warehouseId)) {
        setInvoiceStockError('Pilih gudang pengeluaran untuk setiap barang persediaan.');
        return;
      }
      setIsCreatingInvoice(true);
      try {
        const invoiceItems=invoiceWO.services.map(service=>{const item=data.items.find(candidate=>candidate.id===service.itemId);return item?.type==='Persediaan'?{...service,warehouseId:invoiceItemWarehouses[service.id]}:service});
        const invoice = await createInvoiceFromWO(invoiceWO.id, invoiceCashPayment, invoiceTransferPayment, invoiceDate, invoicePayment > 0 ? invoicePaymentDate : undefined, invoiceBackdateReason, invoiceItems, normalizedManualReceiptNumber);
      if (invoice) {
        setSuccessMsg(`Faktur ${invoice.invoiceNumber} berhasil dibuat dari ${invoiceWO.woNumber}!`);
        setTimeout(() => setSuccessMsg(''), 4000);
      }
        setInvoiceWO(null);
        setInvoiceCashPayment(0);
        setInvoiceTransferPayment(0);
      } catch (error: any) {
        setInvoiceStockError(error?.message || 'Faktur gagal dibuat. Periksa stok dan gudang lalu coba lagi.');
      } finally {
        setIsCreatingInvoice(false);
      }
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
  const activeServiceEditorMasterName = activeServiceEditorItem
    ? cleanPackageLabel(activeServiceEditorMaster?.name?.trim() || activeServiceEditorItem.name.replace(/^\s*-\s*/, '').trim())
    : '—';
  const activeServiceEditorUnit = activeServiceEditorMaster
    ? (activeServiceEditorMaster.unit?.trim()
      || (activeServiceEditorMaster.type === 'Jasa' ? 'JASA' : activeServiceEditorMaster.type === 'Group' ? 'PAKET' : 'PCS'))
    : '—';
  const activeServiceEditorBranchId = editingWO?.branchId || resolveBranchId();
  const activeServiceEditorBranchStock = activeServiceEditorMaster?.branchStocks?.[activeServiceEditorBranchId];
  const activeServiceEditorBranchWarehouses = data.warehouses
    .filter(warehouse => warehouse.branchId === activeServiceEditorBranchId && warehouse.isActive && !warehouse.isSystem);
  const activeServiceEditorWarehouseIds = new Set(activeServiceEditorBranchWarehouses.map(warehouse => warehouse.id));
  const activeServiceEditorSellableWarehouseIds = new Set(activeServiceEditorBranchWarehouses
    .filter(warehouse => warehouse.isSellable)
    .map(warehouse => warehouse.id));
  const activeServiceEditorWarehouseStocks = activeServiceEditorMaster
    ? data.warehouseStocks.filter(stock => stock.itemId === activeServiceEditorMaster.id && activeServiceEditorWarehouseIds.has(stock.warehouseId))
    : [];
  const activeServiceEditorHasBranchStock = Boolean(activeServiceEditorBranchStock || activeServiceEditorBranchWarehouses.length > 0);
  const activeServiceEditorStock = activeServiceEditorBranchStock?.stock
    ?? (activeServiceEditorBranchWarehouses.length > 0
      ? activeServiceEditorWarehouseStocks.reduce((sum, stock) => sum + stock.quantity, 0)
      : undefined);
  const activeServiceEditorSellableStock = activeServiceEditorBranchWarehouses.length > 0
    ? activeServiceEditorWarehouseStocks
      .filter(stock => activeServiceEditorSellableWarehouseIds.has(stock.warehouseId))
      .reduce((sum, stock) => sum + stock.quantity - (Number(stock.reservedQuantity) || 0), 0)
    : activeServiceEditorBranchStock?.sellableStock;
  const activeServiceEditorWarehouseLabel = !activeServiceEditorMaster
    ? 'Data master tidak tersedia'
    : activeServiceEditorMaster.type === 'Persediaan'
      ? 'Dipilih saat membuat faktur'
      : activeServiceEditorMaster.type === 'Group'
        ? 'Per komponen saat membuat faktur'
        : 'Tidak menggunakan stok';
  const activeServiceEditorTechnician = formData.technicianName
    || editingWO?.technicianName
    || 'Belum dipilih';
  const directEditorCompatibilities = activeServiceEditorMaster?.vehicleCompatibilities || [];
  const packageEditorCompatibilities = activeServiceEditorMembers.flatMap(member => (
    masterItemForService(member)?.vehicleCompatibilities || []
  ));
  const activeServiceEditorCompatibilities = [...new Map(
    (directEditorCompatibilities.length ? directEditorCompatibilities : packageEditorCompatibilities)
      .map(row => [formatVehicleCompatibility(row), row])
  ).values()];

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
    const finance = financialTimeline.woId === wo.id ? financialTimeline : EMPTY_FINANCIAL_TIMELINE;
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

  return (
    <div className="app-module-page">
      <div className={`${ui.childBar} ${showModal ? '!hidden lg:!flex' : ''}`}>
        <button type="button" onClick={() => { void requestCloseEditor(); }} className={ui.childListTab} title="Daftar Order Kerja">
          <ListPlus className="h-5 w-5" />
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
          <button type="button" onClick={() => window.open('/help?article=alur-order-kerja', '_blank')} className="flex h-8 w-10 items-center justify-center rounded bg-amber-500 text-white" title="Panduan Work Order"><Lightbulb className="h-4 w-4" /></button>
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
      <div className="app-workorder-mobile-toolbar border-y border-gray-300 bg-[#eeeeee] px-2 py-2 shadow-sm lg:px-3">
        <div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-2 lg:flex lg:flex-wrap lg:gap-x-2 lg:gap-y-1.5">
          <div className="order-5 col-span-4 relative min-w-0 w-full lg:ml-auto lg:min-w-[260px] lg:flex-[0_1_360px] xl:min-w-[300px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Cari WO, perusahaan, PIC, supir, telepon, atau plat..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              className={`${ui.search} w-full pl-9 pr-3`}
            />
          </div>
          <div className="order-3 flex min-w-0 items-center gap-2 lg:order-1 lg:flex-shrink-0">
            <IndonesianDateInput clearable value={dateFrom} onChange={setWorkOrderFromDate} ariaLabel="Tanggal awal Order Kerja" title="Tanggal awal Order Kerja" className="h-9 min-w-0 w-full text-xs sm:text-sm lg:w-36" />
            <span className="text-xs text-gray-500">s/d</span>
            <IndonesianDateInput clearable value={dateTo} min={dateFrom || undefined} disabled={!dateFrom} onChange={setWorkOrderToDate} ariaLabel="Tanggal akhir Order Kerja" title="Tanggal akhir Order Kerja" className="h-9 min-w-0 w-full text-xs sm:text-sm lg:w-36" />
          </div>
          {hasPermission('wo:create') && <button type="button" onClick={openNewRegistration} className="order-1 inline-flex h-9 w-11 flex-shrink-0 items-center justify-center rounded bg-blue-800 text-white shadow-sm hover:bg-blue-700 lg:order-3 lg:w-14"><Plus className="h-5 w-5" /></button>}
          <button type="button" onClick={() => void handleRefresh()} disabled={isLoading} className="order-2 inline-flex h-9 w-11 flex-shrink-0 items-center justify-center rounded border border-blue-600 bg-white text-blue-700 hover:bg-blue-50 disabled:opacity-50 lg:order-4" title="Refresh data">
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <ActiveFilterResetButton active={activeFilterCount > 0} onReset={resetWorkOrderFilters} className="order-4 lg:order-1" />
          <div className="order-4 relative flex-shrink-0 lg:order-1" tabIndex={-1} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setShowFilterPanel(false); }}>
            <button type="button" onClick={() => setShowFilterPanel(value => !value)} className={`inline-flex h-9 items-center gap-1 rounded border px-2 text-xs font-semibold sm:gap-2 sm:px-3 sm:text-sm ${showFilterPanel || activeFilterCount > 0 ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-blue-600 bg-white text-blue-700 hover:bg-blue-50'}`} title="Filter daftar WO"><Filter className="h-4 w-4" /> Filter{activeFilterCount > 0 && <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] leading-none text-white">{activeFilterCount}</span>}</button>
            {showFilterPanel && <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[min(360px,calc(100vw-16px))] rounded-xl border border-gray-200 bg-white p-4 shadow-xl lg:left-0 lg:right-auto lg:w-[min(360px,calc(100vw-24px))]">
              <div className="mb-3 flex items-center justify-between border-b border-gray-100 pb-2"><strong className="text-sm text-gray-800">Filter Order Kerja</strong><button type="button" onClick={resetWorkOrderFilters} className="text-xs font-semibold text-blue-700 hover:underline">Clear</button></div>
              <label className="mt-3 block text-xs font-semibold text-gray-600">Status WO
                <select value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)} className="mt-1 h-10 w-full rounded border border-gray-400 bg-white px-3 text-sm font-normal outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-300">
                  <option value="">Semua</option>
                  <option value="active">Aktif — Register &amp; Dikerjakan</option>
                  <option value="inactive">Nonaktif — Selesai &amp; Lost Sales</option>
                  <option value="Register">Register</option>
                  <option value="Proses">Dikerjakan</option>
                  <option value="Selesai">Selesai</option>
                  <option value="Closed">Lost Sales</option>
                </select>
              </label>
              <label className="mt-3 block text-xs font-semibold text-gray-600">Perhatian
                <select value={filterAttention} onChange={(event) => setFilterAttention(event.target.value as typeof filterAttention)} className="mt-1 h-10 w-full rounded border border-gray-400 bg-white px-3 text-sm font-normal outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-300">
                  <option value="all">Semua</option>
                  <option value="attention">Butuh Tindakan</option>
                  <option value="overdue">Terlambat / Kritis</option>
                  {Object.entries(WORK_ORDER_ATTENTION_LABELS).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
                </select>
              </label>
              <button type="button" onClick={() => setShowFilterPanel(false)} className="mt-4 h-10 w-full rounded-lg bg-blue-600 text-sm font-semibold text-white">Terapkan Filter</button>
            </div>}
          </div>
          {(periodFilter === 'custom' && (dateFrom || dateTo) && dateFrom !== dateTo) && <span className="order-4 text-xs text-blue-700 lg:order-1">{dateFrom || 'Awal'} s.d. {dateTo || 'Akhir'}</span>}
          <div className="order-2 hidden h-0 basis-full lg:block" />
          <div className="order-6 hidden flex-wrap items-center gap-2 lg:flex xl:flex-nowrap">
          <button type="button" className="inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded border border-gray-300 bg-white text-gray-600 hover:bg-gray-50" title="Download"><Download className="h-4 w-4" /></button>
          <details data-wo-action-menu className="relative" onToggle={handleActionMenuToggle} onBlur={handleActionMenuBlur} onKeyDown={handleActionMenuKeyDown}>
            <summary aria-label="Cetak Order Kerja" title="Cetak Order Kerja" className="inline-flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded border border-gray-300 bg-white text-gray-600 hover:bg-gray-50"><Printer className="h-4 w-4" /></summary>
            <div onClick={closeActionMenuAfterChoice} className="absolute right-0 z-50 max-h-64 w-72 overflow-auto rounded border bg-white py-1 text-sm shadow-lg">
              {desktopWOs.map(wo => <button type="button" key={wo.id} onClick={() => printWorkOrder(wo)} className="block w-full px-3 py-2 text-left hover:bg-blue-50">{wo.woNumber} · {wo.customerName}</button>)}
              {!desktopWOs.length && <p className="px-3 py-2 text-gray-500">Tidak ada WO untuk dicetak.</p>}
            </div>
          </details>
          <div className="relative flex-shrink-0" tabIndex={-1} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setShowColumnPicker(false); }}>
            <button type="button" onClick={() => setShowColumnPicker(value => !value)} className={`inline-flex h-9 w-9 items-center justify-center rounded border ${showColumnPicker ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-50'}`} title="Pilih kolom">
              <Settings2 className="h-4 w-4" />
            </button>
            {showColumnPicker && (
              <div className="absolute right-0 top-[calc(100%+6px)] z-30 w-64 rounded-xl border border-gray-200 bg-white p-3 shadow-xl">
                <div className="mb-2 flex items-center justify-between border-b border-gray-100 pb-2"><span className="text-sm font-bold text-gray-800">Kolom Daftar WO</span><button type="button" onClick={() => setShowColumnPicker(false)} className="p-1 text-gray-400"><X className="h-4 w-4" /></button></div>
                {WORK_ORDER_COLUMNS.map(column => (
                  <label key={column.key} className={`flex items-center gap-2 rounded-lg px-2 py-2 text-sm ${column.locked ? 'cursor-not-allowed bg-gray-50 text-gray-500' : 'cursor-pointer hover:bg-blue-50'}`}>
                    <input type="checkbox" checked={isColumnVisible(column.key)} disabled={column.locked} onChange={() => toggleColumn(column.key)} className="h-4 w-4 rounded border-gray-300 text-blue-600" />
                    <span>{column.label}</span>
                    {column.locked && <span className="ml-auto text-[10px] font-semibold uppercase text-gray-400">Wajib</span>}
                  </label>
                ))}
                <div className="mt-3 flex gap-2 border-t border-gray-100 pt-3"><button type="button" onClick={() => updateVisibleColumns(DEFAULT_WORK_ORDER_COLUMNS)} className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700">Semua</button><button type="button" onClick={() => updateVisibleColumns(['number', 'date', 'customer', 'attention', 'actions'])} className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50">Ringkas</button></div>
                <button type="button" onClick={workOrderTable.resetLayout} className="mt-2 w-full rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50">Reset Urutan &amp; Lebar</button>
              </div>
            )}
          </div>
          </div>
          <span className="order-6 hidden h-9 min-w-14 items-center justify-center rounded border border-gray-300 bg-white px-3 text-sm text-gray-700 lg:flex">{filteredWOs.length}</span>
        </div>
      </div>
      <div className="hidden px-3 py-0.5">
        <div className="flex flex-col gap-2">
          {/* Quick list toggles */}
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
              <input type="text" placeholder="Cari WO, perusahaan, PIC, supir, telepon, atau plat..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="h-12 w-full rounded-lg border border-gray-300 bg-white pl-10 pr-4 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
            </div>
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={isLoading}
              className="inline-flex h-12 flex-shrink-0 items-center justify-center gap-2 rounded-lg border border-blue-200 bg-white px-3 text-sm font-semibold text-blue-700 transition-colors hover:bg-blue-50 disabled:cursor-wait disabled:opacity-60"
              title="Ambil ulang data Order Kerja dari server"
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden lg:inline">{isLoading ? 'Memuat…' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={todayOnly}
              onClick={() => setTodayOnly(value => !value)}
              className={`flex h-12 flex-shrink-0 items-center justify-between gap-3 px-2 transition-colors lg:w-[180px] ${
                todayOnly
                  ? 'text-blue-800'
                  : 'text-gray-600'
              }`}
            >
              <span className="flex items-center gap-2 text-left">
                <CalendarDays className={`h-4 w-4 ${todayOnly ? 'text-blue-600' : 'text-gray-400'}`} />
                <span>
                  <span className="block text-xs font-semibold">Hari Ini</span>
                </span>
              </span>
              <span className={`relative flex h-7 w-16 flex-shrink-0 items-center rounded-full px-1 transition-colors ${todayOnly ? 'bg-blue-600' : 'bg-gray-300'}`}>
                <span className={`absolute text-[8px] font-bold text-white ${todayOnly ? 'left-2' : 'right-1.5'}`}>{todayOnly ? 'ON' : 'OFF'}</span>
                <span className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${todayOnly ? 'translate-x-9' : 'translate-x-0'}`} />
              </span>
            </button>

            {/* Toggle cabang hanya muncul untuk cabang yang dipilih pada dropdown header. */}
            {!isAllBranchDropdown && (
              <button
                type="button"
                role="switch"
                aria-checked={activeBranchOnly || !canViewAllBranches}
                disabled={!canViewAllBranches}
                onClick={() => canViewAllBranches && setActiveBranchOnly(value => !value)}
                title={!canViewAllBranches ? 'Akun ini hanya boleh melihat cabangnya sendiri' : activeBranchOnly ? `Matikan untuk melihat semua cabang aktif` : `Aktifkan untuk hanya melihat ${selectedBranchLabel}`}
                className={`flex h-12 flex-shrink-0 items-center justify-between gap-3 px-2 transition-colors lg:w-[205px] ${
                  activeBranchOnly || !canViewAllBranches
                    ? 'text-emerald-800'
                    : 'text-gray-500'
                } ${!canViewAllBranches ? 'cursor-not-allowed opacity-80' : ''}`}
              >
                <span className="flex min-w-0 items-center gap-2 text-left">
                  <Building2 className={`h-4 w-4 flex-shrink-0 ${activeBranchOnly || !canViewAllBranches ? 'text-emerald-600' : 'text-gray-400'}`} />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-bold">{selectedBranchLabel}</span>
                  </span>
                </span>
                <span className={`relative flex h-7 w-16 flex-shrink-0 items-center rounded-full px-1 transition-colors ${activeBranchOnly || !canViewAllBranches ? 'bg-emerald-600' : 'bg-gray-300'}`}>
                  <span className={`absolute text-[8px] font-bold text-white ${activeBranchOnly || !canViewAllBranches ? 'left-2' : 'right-1.5'}`}>{activeBranchOnly || !canViewAllBranches ? 'ON' : 'OFF'}</span>
                  <span className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${activeBranchOnly || !canViewAllBranches ? 'translate-x-9' : 'translate-x-0'}`} />
                </span>
              </button>
            )}

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="h-12 flex-shrink-0 rounded-lg border border-gray-300 bg-white px-4 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500 lg:w-[190px]"
            >
              <option value="">Semua Status</option>
              <option value="Register">Register</option>
              <option value="Closed">Lost Sales</option>
              <option value="Proses">Dikerjakan</option>
              <option value="Selesai">Selesai</option>
            </select>

            <div className="relative hidden flex-shrink-0 lg:block">
              <button
                type="button"
                onClick={() => setShowColumnPicker(value => !value)}
                className={`inline-flex h-12 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-semibold transition-colors ${showColumnPicker ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'}`}
                title="Pilih kolom yang tampil"
              >
                <Settings2 className="h-4 w-4" />
                Kolom
              </button>
              {showColumnPicker && (
                <div className="absolute right-0 top-[calc(100%+6px)] z-30 w-64 rounded-xl border border-gray-200 bg-white p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between border-b border-gray-100 pb-2">
                    <span className="text-sm font-bold text-gray-800">Kolom Daftar WO</span>
                    <button type="button" onClick={() => setShowColumnPicker(false)} className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700" aria-label="Tutup pilihan kolom"><X className="h-4 w-4" /></button>
                  </div>
                  <div className="space-y-1">
                    {WORK_ORDER_COLUMNS.map(column => (
                      <label key={column.key} className={`flex items-center gap-2 rounded-lg px-2 py-2 text-sm ${column.locked ? 'cursor-not-allowed bg-gray-50 text-gray-500' : 'cursor-pointer text-gray-700 hover:bg-blue-50'}`}>
                        <input
                          type="checkbox"
                          checked={isColumnVisible(column.key)}
                          disabled={column.locked}
                          onChange={() => toggleColumn(column.key)}
                          className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span>{column.label}</span>
                        {column.locked && <span className="ml-auto text-[10px] font-semibold uppercase text-gray-400">Wajib</span>}
                      </label>
                    ))}
                  </div>
                  <div className="mt-3 flex gap-2 border-t border-gray-100 pt-3">
                    <button type="button" onClick={() => updateVisibleColumns(DEFAULT_WORK_ORDER_COLUMNS)} className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700">Tampilkan Semua</button>
                    <button type="button" onClick={() => updateVisibleColumns(['number', 'date', 'customer', 'attention', 'createdBy', 'actions'])} className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50">Ringkas</button>
                  </div>
                  <button type="button" onClick={workOrderTable.resetLayout} className="mt-2 w-full rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50">Reset Urutan &amp; Lebar</button>
                </div>
              )}
            </div>

          </div>

          <div className="hidden">
            <span>
              {todayOnly
                ? `Hari ini: ${todayDate}`
                : dateFrom || dateTo
                ? `${dateFrom || 'awal'} – ${dateTo || 'akhir'}`
                : 'Semua tanggal'}
              {' · '}{branchScopeLabel}
            </span>
            <span className="font-semibold text-gray-800">{filteredWOs.length} WO</span>
          </div>
        </div>
      </div>

      {/* Desktop Work Order List */}
      {filteredWOs.length > 0 && (
        <div className={"app-fill-stack " + (`${ui.tableShell} mx-3 mt-0.5 hidden shadow-sm lg:block`)}>
          <div className="app-table-scroll app-table-scroll--fill max-h-[calc(100vh-238px)] overflow-auto">
            <table className="w-full min-w-[1200px] table-fixed text-left" style={{ minWidth: Math.max(1200, orderedVisibleWorkOrderColumns.reduce((sum, key) => sum + (workOrderTable.isDesktop ? workOrderTable.widths[key] : WORK_ORDER_COLUMN_WIDTHS[key]), 0)) }}>
              <colgroup>
                {orderedVisibleWorkOrderColumns.map(key => <col key={key} style={{ width: workOrderTable.isDesktop ? workOrderTable.widths[key] : WORK_ORDER_COLUMN_WIDTHS[key] }} />)}
              </colgroup>
              <thead className="sticky top-0 z-10 bg-blue-800 text-xs uppercase tracking-wide text-white">
                <tr>
                  {orderedVisibleWorkOrderColumns.map(key => (
                    <ConfigurableTableHeaderCell
                      key={key}
                      columnKey={key}
                      label={key === 'attention' ? '!' : WORK_ORDER_COLUMNS.find(column => column.key === key)?.label || key}
                      sortable={workOrderTable.isDesktop && WORK_ORDER_SORTABLE_COLUMNS.includes(key)}
                      movable={workOrderTable.isDesktop && key !== 'actions'}
                      sort={workOrderTable.sort}
                      align={key === 'total' || key === 'actions' ? 'right' : key === 'attention' ? 'center' : 'left'}
                      stickyRight={key === 'actions'}
                      onMove={workOrderTable.moveColumn}
                      onSort={workOrderTable.toggleSort}
                      onResize={workOrderTable.beginResize}
                      onResetWidth={workOrderTable.resetWidth}
                    />
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {desktopWOs.map((wo) => (
                  <tr key={wo.id} className="transition-colors hover:bg-blue-50/50">
                    {orderedVisibleWorkOrderColumns.map(key => {
                      if (key === 'number') return <td key={key} className="overflow-hidden px-4 py-3">
                      <button type="button" onClick={() => openWorkOrderStandard(wo)} className="text-left">
                        <span className="flex items-center gap-2"><span className="font-mono text-sm font-bold text-blue-700 hover:underline">{wo.woNumber}</span><span className="inline-flex flex-col items-center"><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${isTransferredWorkOrder(wo) ? 'bg-violet-100 text-violet-800' : statusColors[wo.status] || 'bg-gray-100 text-gray-700'}`}>{workOrderDocumentStatus(wo)}</span><WorkOrderPaidStamp wo={wo} invoices={data.invoices} /></span></span>
                        <span className="mt-0.5 block text-xs font-semibold text-gray-500">{data.branches.find(b => b.id === wo.branchId)?.name.replace('CABANG ', '') || wo.branchId}</span>
                        {wo.invoiceId && <span className="mt-0.5 block text-[10px] font-semibold text-emerald-700">Faktur {wo.invoiceNumber || 'tersedia'}</span>}
                      </button>
                    </td>;
                      if (key === 'date') return <td key={key} className="overflow-hidden whitespace-nowrap px-4 py-3">
                      <span className="block text-sm text-gray-800">{formatBusinessDate(wo.date)}</span>
                      <span className="mt-0.5 block text-xs text-gray-500">
                        {wo.transactionTime ? wo.transactionTime.slice(0, 5) : '—'}
                      </span>
                      {wo.status === 'Proses' && wo.estimatedCompletionAt && (
                        <span data-wo-estimated-deadline className="mt-1 block text-[10px] font-semibold text-blue-700" title={formatAuditTime(wo.estimatedCompletionAt)}>
                          Target selesai {formatAuditTime(wo.estimatedCompletionAt)}
                        </span>
                      )}
                    </td>;
                      if (key === 'attention') return <td key={key} className="overflow-hidden px-2 py-3 text-center">
                      {attentionByWorkOrderId.has(wo.id) && (
                        <button
                          type="button"
                          onClick={() => {
                            const attention = attentionByWorkOrderId.get(wo.id);
                            if (attention?.kind === 'payment' && attention.invoice) openCustomerPayments(attention.invoice.id, true);
                            else if (attention?.kind === 'invoice' && hasPermission('invoice:create')) handleOpenInvoiceModal(wo);
                            else openWorkOrderStandard(wo);
                          }}
                          className={`inline-flex min-h-8 max-w-full items-center justify-center gap-1.5 rounded px-2 py-1 text-[10px] font-bold leading-tight ${attentionByWorkOrderId.get(wo.id)?.severity === 'critical' ? 'bg-red-50 text-red-700 hover:bg-red-100' : 'bg-amber-50 text-amber-700 hover:bg-amber-100'}`}
                          title={`${attentionByWorkOrderId.get(wo.id)?.label}: ${attentionByWorkOrderId.get(wo.id)?.description}`}
                          aria-label={attentionByWorkOrderId.get(wo.id)?.label}
                        >
                          {['register', 'process'].includes(attentionByWorkOrderId.get(wo.id)?.kind || '') ? <CircleAlert className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
                          <span data-wo-attention-label>{attentionByWorkOrderId.get(wo.id)?.label}</span>
                        </button>
                      )}
                    </td>;
                      if (key === 'customer') return <td key={key} className="overflow-hidden px-4 py-3">
                      <WorkOrderCustomerVehicleIdentity
                        className="w-full"
                        customerName={customerIdentityForWO(wo).title}
                        phone={`${customerIdentityForWO(wo).showPic ? `PIC: ${customerIdentityForWO(wo).picName} · ` : ''}${customerIdentityForWO(wo).phone}`}
                        plateNumber={wo.plateNumber}
                        vehicleInfo={wo.vehicleInfo}
                        driverName={customerIdentityForWO(wo).driverName}
                        driverPhone={customerIdentityForWO(wo).driverPhone}
                      />
                    </td>;
                      if (key === 'services') return <td key={key} className="overflow-hidden px-4 py-3">
                      <span className="block w-full truncate text-sm text-gray-800">
                        {wo.services.map(service => service.name).join(', ') || 'Belum ada layanan'}
                      </span>
                      <span className="block text-xs text-gray-500">{wo.services.length} item layanan</span>
                    </td>;
                      if (key === 'total') return <td key={key} className="overflow-hidden whitespace-nowrap px-4 py-3 text-right text-sm">
                      <WorkOrderEstimateAmount amount={wo.total} isLostSales={isLostSalesStatus(wo.status)} />
                    </td>;
                      if (key === 'createdBy') return <td key={key} className="overflow-hidden px-4 py-3">
                      <span className="block w-full truncate text-sm font-semibold text-gray-800" title={wo.createdByName || 'Data lama belum memiliki pencatat pembuat'}>
                        {wo.createdByName || '—'}
                      </span>
                    </td>;
                      if (key === 'actions') return <td key={key} className="sticky right-0 overflow-hidden bg-inherit px-4 py-3 shadow-[-4px_0_10px_rgba(0,0,0,0.05)]">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => shareWorkOrderToWhatsApp(wo)}
                          className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700"
                          title="Bagikan WO ke WhatsApp"
                          aria-label={`Bagikan ${wo.woNumber} ke WhatsApp`}
                        >
                          <MessageCircle className="h-4 w-4" />
                        </button>
                        <button onClick={() => openWorkOrderStandard(wo)} className="rounded-lg p-2 text-gray-600 hover:bg-gray-100 hover:text-blue-700" title="Buka WO">
                          <Eye className="h-4 w-4" />
                        </button>
                        {canShowAdminRowActions && canEditWorkOrderInActiveBranch(wo) && !wo.invoiceId && (
                          <button onClick={() => handleOpenModal(wo)} className="rounded-lg p-2 text-blue-600 hover:bg-blue-100" title="Edit">
                            <Edit className="h-4 w-4" />
                          </button>
                        )}
                        {canShowAdminRowActions && hasPermission('wo:delete') && isDeletableWorkOrderStatus(wo.status) && !wo.invoiceId && (
                          <button onClick={() => void handleDelete(wo)} className="rounded-lg p-2 text-red-600 hover:bg-red-100" title="Hapus">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>;
                      return null;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-gray-200 bg-gray-50 px-4 py-3 text-xs text-gray-600">
            <span>Klik nomor WO atau ikon mata untuk membuka WO pada form standar.</span>
            <span className="font-semibold">{filteredWOs.length} order kerja</span>
          </div>
        </div>
      )}
      {filteredWOs.length === 0 && (
        <div className="hidden rounded-xl border border-gray-200 bg-white p-12 text-center shadow-sm lg:block">
          <Wrench className="mx-auto mb-3 h-12 w-12 text-gray-300" />
          <p className="text-lg font-medium text-gray-900">Tidak ada order kerja</p>
          <p className="text-sm text-gray-500">
            {todayOnly
              ? `Tidak ada WO hari ini di ${branchScopeLabel}. Matikan filter Hari Ini untuk melihat riwayat.`
              : 'Ubah filter atau buat Order Kerja baru.'}
          </p>
        </div>
      )}

      {/* Ringkasan WO mobile: padat, urutan informasi mengikuti alur operasional. */}
      <div className="space-y-2 px-2 pb-3 pt-2 lg:hidden">
        {filteredWOs.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white px-4 py-10 text-center shadow-sm">
            <Wrench className="mx-auto mb-2 h-9 w-9 text-gray-300" />
            <p className="font-semibold text-gray-900">Tidak ada Servis Job</p>
            <p className="mt-1 text-xs text-gray-500">Ubah filter atau tekan + New untuk registrasi kendaraan masuk.</p>
          </div>
        ) : filteredWOs.map(wo => {
          const serviceNames = wo.services.map(service => service.name);
          const branchName = data.branches.find(branch => branch.id === wo.branchId)?.name.replace('CABANG ', '') || wo.branchId;
          return (
            <article key={`compact-${wo.id}`} className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
              <button type="button" onClick={() => openWorkOrderStandard(wo)} className="block w-full px-3 pb-2.5 pt-3 text-left">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-2"><span className="truncate font-mono text-sm font-bold text-blue-700">{wo.woNumber}</span></div>
                    <p className="mt-0.5 whitespace-nowrap text-[11px] text-gray-500">{formatBusinessDate(wo.date)}{wo.transactionTime ? ` · ${wo.transactionTime.slice(0, 5)}` : ''}</p>
                  </div>
                  <div className="flex flex-shrink-0 items-center gap-1.5">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${isTransferredWorkOrder(wo) ? 'bg-violet-100 text-violet-800' : statusColors[wo.status] || 'bg-gray-100 text-gray-700'}`}>{workOrderDocumentStatus(wo)}</span>
                    <WorkOrderPaidStamp wo={wo} invoices={data.invoices} />
                  </div>
                </div>
                <WorkOrderCustomerVehicleIdentity
                  className="mt-1"
                  customerName={customerIdentityForWO(wo).title}
                  phone={`${customerIdentityForWO(wo).showPic ? `PIC: ${customerIdentityForWO(wo).picName} · ` : ''}${customerIdentityForWO(wo).phone}`}
                  plateNumber={wo.plateNumber}
                  vehicleInfo={wo.vehicleInfo}
                  driverName={customerIdentityForWO(wo).driverName}
                  driverPhone={customerIdentityForWO(wo).driverPhone}
                />
                {wo.description && <p className="mt-1 line-clamp-2 text-xs text-gray-600"><span className="font-semibold text-gray-700">Keluhan:</span> {wo.description}</p>}
                <p className="mt-1 truncate text-xs text-gray-500">
                  <span className="font-semibold text-gray-700">Layanan:</span>{' '}
                  {serviceNames.length ? `${serviceNames.slice(0, 2).join(', ')}${serviceNames.length > 2 ? ` +${serviceNames.length - 2}` : ''}` : 'Belum ada layanan'}
                </p>
                {wo.status === 'Proses' && wo.estimatedCompletionAt && (
                  <p data-wo-estimated-deadline className="mt-1 text-xs font-semibold text-blue-700">
                    Target selesai {formatAuditTime(wo.estimatedCompletionAt)}
                  </p>
                )}
                <div className="mt-2 flex min-h-6 items-center border-t border-gray-100 pt-1.5 text-xs">
                  {attentionByWorkOrderId.has(wo.id) ? (
                    <span data-wo-attention-label className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${attentionByWorkOrderId.get(wo.id)?.severity === 'critical' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`} title={attentionByWorkOrderId.get(wo.id)?.description}>
                      {['register', 'process'].includes(attentionByWorkOrderId.get(wo.id)?.kind || '') ? <CircleAlert className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                      {attentionByWorkOrderId.get(wo.id)?.label}
                    </span>
                  ) : <span className="text-gray-400">Status: {workOrderDocumentStatus(wo)}</span>}
                </div>
              </button>
              <div className="flex items-center gap-1.5 border-t border-gray-100 bg-gray-50 px-3 py-2">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold text-gray-400">{branchName}</span>
                {wo.invoiceId && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Faktur {wo.invoiceNumber || 'tersedia'}</span>}
                </div>
                <span className="shrink-0 text-xs">
                  <WorkOrderEstimateAmount amount={wo.total} isLostSales={isLostSalesStatus(wo.status)} />
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                <button type="button" onClick={() => openWorkOrderStandard(wo)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600" aria-label={`Buka ${wo.woNumber}`}><Eye className="h-4 w-4" /></button>
                {canShowAdminRowActions && canEditWorkOrderInActiveBranch(wo) && !wo.invoiceId && (
                  <button type="button" onClick={() => handleOpenModal(wo)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-blue-200 bg-white text-blue-600" aria-label={`Edit ${wo.woNumber}`}><Edit className="h-4 w-4" /></button>
                )}
                {canShowAdminRowActions && hasPermission('wo:delete') && isDeletableWorkOrderStatus(wo.status) && !wo.invoiceId && (
                  <button type="button" onClick={() => void handleDelete(wo)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-white text-red-600" aria-label={`Hapus ${wo.woNumber}`}><Trash2 className="h-4 w-4" /></button>
                )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Layout kartu lama dipertahankan sementara sebagai referensi, tidak dirender. */}
      <div className="hidden">
        {filteredWOs.length === 0 ? (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
            <Wrench className="w-12 h-12 mx-auto mb-3 text-gray-300" />
            <p className="text-lg font-medium text-gray-900">Tidak ada order kerja</p>
            <p className="text-sm text-gray-500">
              {todayOnly
                ? `Tidak ada WO hari ini di ${branchScopeLabel}. Matikan filter Hari Ini untuk melihat riwayat.`
                : 'Klik "Buat Order Kerja" untuk menambahkan order baru.'}
            </p>
          </div>
        ) : (
          filteredWOs.map((wo) => (
            <div key={wo.id} className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden hover:shadow-md transition-shadow">
              <div className="p-6">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-4">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-gradient-to-br from-orange-500 to-red-600 rounded-xl flex items-center justify-center">
                      <Wrench className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-gray-900 text-lg">{wo.woNumber}</h3>
                        {wo.continuedFromWoNumber && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full bg-cyan-100 px-2 py-0.5 text-[10px] font-semibold text-cyan-700"
                            title={`Lanjutan dari ${wo.continuedFromWoNumber} di ${wo.continuedFromBranchName}`}
                          >
                            <ArrowLeftRight className="h-3 w-3" />
                            Lanjutan {wo.continuedFromWoNumber}
                          </span>
                        )}
                        {wo.continuedToWoNumber && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                            title={`Sudah dilanjutkan di ${wo.continuedToWoNumber} (${wo.continuedToBranchName})`}
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Dilanjutkan → {wo.continuedToWoNumber}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-gray-500">
                        {wo.date} • {wo.plateNumber}
                        <> • <span className="font-medium text-blue-600">{data.branches.find(b => b.id === wo.branchId)?.name.replace('CABANG ', '') || wo.branchId}</span></>
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold ${isTransferredWorkOrder(wo) ? 'bg-violet-100 text-violet-800' : statusColors[wo.status]}`}
                      title={`Status saat ini: ${workOrderDocumentStatus(wo)}`}
                    >
                      {wo.status === 'Register' && '0.'}
                      {wo.status === 'Proses' && '1.'}
                      {wo.status === 'Selesai' && '2.'}
                      {wo.status === 'Closed' && !wo.continuedToWoId && '✕'}
                      <span>{workOrderDocumentStatus(wo)}</span>
                    </span>

                    {/* Tombol aksi status berurutan */}
                    {canEditWorkOrderInActiveBranch(wo) && wo.status === 'Register' && !wo.continuedToWoId && (
                      <button onClick={() => handleOpenDiagnosis(wo)} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white">{wo.services.length ? 'Edit Layanan' : '+ Tambah Layanan'}</button>
                    )}
                    {canEditWorkOrderInActiveBranch(wo) && wo.status === 'Proses' && (
                      <button
                        onClick={() => openCompletionModal(wo)}
                        className="inline-flex items-center gap-1 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700"
                        title="Pekerjaan selesai, siap dibuat faktur"
                      >
                        Tandai Selesai
                      </button>
                    )}
                    {wo.status === 'Closed' && wo.cancelReason && (
                      <span className="text-[11px] italic text-gray-500" title={wo.cancelReason}>
                        Alasan: {wo.cancelReason}
                      </span>
                    )}
                    {wo.invoiceId ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-green-100 text-green-700 rounded-lg text-sm font-medium">
                        <FileText className="w-4 h-4" />
                        {wo.invoiceNumber}
                      </span>
                    ) : wo.status === 'Selesai' && validBillingTotal(wo.total, wo.billingTreatment) ? (
                      hasPermission('invoice:create') && (
                        <button
                          onClick={() => handleOpenInvoiceModal(wo)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-medium transition-colors shadow-sm"
                          title="Buat Faktur dari Order Kerja"
                        >
                          <Receipt className="w-4 h-4" />
                          Buat Faktur
                        </button>
                      )
                    ) : (wo.status === 'Register' || wo.status === 'Proses' || (wo.status === 'Selesai' && !validBillingTotal(wo.total, wo.billingTreatment))) ? (
                      <span
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-medium text-gray-500"
                        title="Tombol faktur tersedia setelah status WO menjadi Selesai"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        {wo.status === 'Selesai' && !validBillingTotal(wo.total, wo.billingTreatment) ? 'Lengkapi layanan & harga' : 'Selesaikan WO untuk membuat faktur'}
                      </span>
                    ) : null}
                    {hasPermission('wo:create')
                      && wo.status === 'Register'
                      && !wo.continuedToWoId
                      && activeBranchId !== 'ALL'
                      && wo.branchId !== activeBranchId && (
                      <button
                        onClick={() => setContinueWO(wo)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-300 bg-cyan-50 px-2.5 py-1.5 text-xs font-semibold text-cyan-700 transition-colors hover:bg-cyan-100"
                        title="Buat WO baru di cabang ini, tarik data pengecekan"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" /> Lanjutkan di Sini
                      </button>
                    )}
                    {wo.status !== 'Closed' && <button
                      type="button"
                      onClick={() => void copyWorkOrder(wo)}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                      title="Salin ringkasan WO"
                    >
                      <Copy className="h-3.5 w-3.5" /> Salin
                    </button>}
                    {wo.status !== 'Closed' && <button
                      type="button"
                      onClick={() => shareWorkOrderToWhatsApp(wo)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      title="Bagikan WO ke WhatsApp"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                    </button>}
                    <button
                      type="button"
                      onClick={() => openWorkOrderStandard(wo)}
                      className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-gray-200 bg-white p-2 text-gray-600 hover:bg-gray-100 hover:text-blue-700"
                      title={wo.status === 'Closed' ? 'Lihat detail Lost Sales' : 'Lihat detail WO'}
                      aria-label={`Lihat detail ${wo.woNumber}`}
                    >
                      <Eye className="h-5 w-5" />
                    </button>
                    {canEditWorkOrderInActiveBranch(wo) && wo.status !== 'Closed' && !wo.invoiceId && (
                      <button
                        onClick={() => handleOpenModal(wo)}
                        className="p-2 text-blue-600 hover:bg-blue-100 rounded-lg transition-colors"
                        title="Edit"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                    )}
                    {canShowAdminRowActions && hasPermission('wo:delete') && isDeletableWorkOrderStatus(wo.status) && !wo.invoiceId && (
                      <button
                        onClick={() => void handleDelete(wo)}
                        className="p-2 text-red-600 hover:bg-red-100 rounded-lg transition-colors"
                        title="Hapus"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                  <div>
                    <p className="text-sm font-medium text-gray-700">Pelanggan</p>
                    <p className="text-gray-900">{wo.customerName}</p>
                    <p className="text-xs text-gray-500">{customerPhoneForWO(wo)}</p>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-700">Kendaraan</p>
                    <p className="text-gray-900">{wo.vehicleInfo}</p>
                  </div>
                </div>

                <div className="border-t border-gray-200 pt-4">
                  <p className="text-sm font-medium text-gray-700 mb-2">Layanan ({wo.services.length})</p>
                  <div className="space-y-2">
                    {wo.services.map((service) => (
                      <div key={service.id} className="flex items-center justify-between text-sm">
                        <div>
                          <span className="font-medium text-gray-900">{service.name}</span>
                          <span className="text-gray-500 ml-2">x{service.qty}</span>
                        </div>
                        <span className="text-gray-900 font-medium">
                          Rp {(service.price * service.qty).toLocaleString('id-ID')}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-200">
                    <span className="font-semibold text-gray-900">Total</span>
                    <span className="text-xl font-bold text-blue-600">
                      Rp {wo.total.toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>

                {wo.continuedToWoNumber && (
                  <div className="mt-4 flex items-start gap-2 rounded-lg border border-slate-300 bg-slate-100 p-3">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-slate-600" />
                    <p className="text-xs text-slate-700">
                      Dilanjutkan ke{' '}
                      <strong className="font-mono">{wo.continuedToWoNumber}</strong> ({wo.continuedToBranchName}).
                    </p>
                  </div>
                )}

                {wo.continuedFromWoNumber && (
                  <div className="mt-4 flex items-start gap-2 rounded-lg border border-cyan-200 bg-cyan-50 p-3">
                    <ArrowLeftRight className="mt-0.5 h-4 w-4 flex-shrink-0 text-cyan-600" />
                    <p className="text-xs text-cyan-800">
                      Lanjutan dari <strong className="font-mono">{wo.continuedFromWoNumber}</strong>
                      {' '}di <strong>{wo.continuedFromBranchName}</strong>.
                    </p>
                  </div>
                )}

                {wo.status === 'Register' && !wo.continuedToWoId && (
                  <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                    <CalendarClock className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600" />
                    <p className="text-xs text-amber-800">
                      <strong>Register</strong> — tambahkan layanan dan harga sebelum pekerjaan disetujui.
                    </p>
                  </div>
                )}

                {(wo.description || wo.notes) && (
                  <div className="mt-4 space-y-2">
                    {wo.description && (
                      <div className="p-3 bg-blue-50 border border-blue-100 rounded-lg">
                        <p className="text-sm text-gray-700">
                          <span className="font-medium text-blue-700">Keterangan:</span> {wo.description}
                        </p>
                      </div>
                    )}
                    {wo.notes && (
                      <div className="p-3 bg-gray-50 rounded-lg">
                        <p className="text-sm text-gray-600">
                          <span className="font-medium">Catatan:</span> {wo.notes}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      </>}

      {/* Detail WO: layar penuh di HP, subtab penuh di desktop. */}
      {detailWO && (
        <div className="fixed inset-0 z-50 block lg:static lg:z-auto lg:px-3 lg:pb-3" role="dialog" aria-modal="true">
          <aside className="absolute inset-0 flex w-full flex-col bg-white shadow-2xl lg:static lg:max-h-[calc(100vh-205px)] lg:min-h-[560px] lg:overflow-hidden lg:rounded-md lg:border lg:border-gray-200 lg:shadow-sm">
            <div className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 sm:px-6 lg:px-3 lg:py-2.5">
              <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
                <span className="text-xs text-gray-500">Nomor: <strong className="font-mono text-gray-900">{detailWO.woNumber}</strong></span>
                <button type="button" title="Cetak Order Kerja" aria-label="Cetak Order Kerja" onClick={() => printWorkOrder(detailWO)} className="rounded p-2 text-gray-600 hover:bg-blue-50"><Printer className="h-4 w-4" /></button>
                <span className="text-xs text-gray-500">Cabang: <strong className="text-gray-900">{data.branches.find(b => b.id === detailWO.branchId)?.name}</strong></span>
                <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${isTransferredWorkOrder(detailWO) ? 'bg-violet-100 text-violet-800' : statusColors[detailWO.status] || 'bg-gray-100 text-gray-700'}`}>{workOrderDocumentStatus(detailWO)}</span>
                {(detailWO.invoiceId || detailWO.invoiceNumber) && hasPermission('invoice:view') && (
                  <button type="button" onClick={() => openLinkedInvoice(detailWO)} className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 hover:underline" title="Buka faktur terkait">
                    <FileText className="h-3.5 w-3.5" /> Faktur: {detailWO.invoiceNumber || 'Buka Faktur'}
                  </button>
                )}
              </div>
              <div className="hidden shrink-0 items-center gap-2 lg:flex">
                {canShowProcessMenu(detailWO) && <details data-wo-action-menu className="group relative" onToggle={handleActionMenuToggle} onBlur={handleActionMenuBlur} onKeyDown={handleActionMenuKeyDown}>
                  <summary className={`${ui.documentAction} cursor-pointer list-none`}>Proses <span className="text-xs">⌄</span></summary>
                  <div onClick={closeActionMenuAfterChoice} className="absolute right-0 z-50 mt-1 w-64 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-xl">
                    {detailWO.status === 'Register' && <><button type="button" disabled={!detailWO.services.length || !validBillingTotal(detailWO.total, detailWO.billingTreatment)} onClick={() => requestStartProcessing(detailWO)} className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-blue-50 disabled:text-gray-300">Mulai Dikerjakan</button><button type="button" onClick={() => requestStatusChange(detailWO, 'Closed')} className="block w-full px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50">Batalkan / Lost Sales</button></>}
                    {detailWO.status === 'Proses' && <><button type="button" onClick={() => openCompletionModal(detailWO)} className="block w-full px-3 py-2 text-left text-sm text-emerald-700 hover:bg-emerald-50">Tandai Selesai</button><button type="button" onClick={() => requestStatusChange(detailWO, 'Closed')} className="block w-full px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50">Batalkan Pekerjaan / Lost Sales</button></>}
                    {detailWO.status === 'Selesai' && !detailWO.invoiceId && <>{hasPermission('invoice:create') && validBillingTotal(detailWO.total, detailWO.billingTreatment) && <button type="button" onClick={() => handleOpenInvoiceModal(detailWO)} className="block w-full px-3 py-2 text-left text-sm font-medium text-emerald-700 hover:bg-emerald-50">Buat Faktur</button>}<button type="button" onClick={() => void handleReopenCompletedWorkOrder(detailWO)} className="block w-full px-3 py-2 text-left text-sm text-orange-700 hover:bg-orange-50">Kembali ke Dikerjakan</button><button type="button" onClick={() => requestStatusChange(detailWO, 'Closed')} className="block w-full px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50">Batalkan / Lost Sales</button></>}
                    {detailWO.invoiceId && <>{hasPermission('invoice:view') && <button type="button" onClick={() => openLinkedInvoice(detailWO)} className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-blue-50">Lihat Faktur</button>}{hasPermission('payment:create') && <button type="button" onClick={() => openCustomerPayments(detailWO.invoiceId || '', true)} className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-blue-50">Proses Pembayaran</button>}</>}
                    {detailWO.status === 'Closed' && !detailWO.continuedToWoId && hasPermission('wo:create') && <button type="button" onClick={() => setLostSalesFollowUp(detailWO)} className="block w-full px-3 py-2 text-left text-sm text-blue-700 hover:bg-blue-50">Tindak Lanjut Lost Sales</button>}
                  </div>
                </details>}
                <button type="button" disabled={Boolean(detailWO.invoiceId) || !canEditWorkOrderInActiveBranch(detailWO)} onClick={() => handleOpenModal(detailWO, true)} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300"><Save className="h-4 w-4" /> Simpan</button>
                <button onClick={() => closeDetailTab(detailWO.id)} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100" title="Tutup tab WO"><X className="h-5 w-5" /></button>
              </div>
              <button onClick={() => closeDetailTab(detailWO.id)} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 lg:hidden" title="Tutup tab WO"><X className="h-5 w-5" /></button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-6 lg:p-3">
              <div className="grid grid-cols-1 gap-3 rounded border border-gray-200 p-3 lg:grid-cols-[minmax(210px,1fr)_minmax(210px,1fr)_230px]">
                <div>
                  <p className="mb-1 flex items-center gap-2 text-sm font-medium text-gray-700"><User className="h-4 w-4 text-blue-600" /> Data Pelanggan <LockKeyhole className="ml-auto h-3.5 w-3.5 text-gray-400" /></p>
                  <div className="flex h-[42px] items-center rounded-lg border border-gray-300 bg-gray-100 px-3 text-sm text-gray-700"><span className="min-w-0 truncate"><strong>{detailWO.customerName}</strong>{customerPhoneForWO(detailWO) && <span className="ml-2 text-xs text-gray-500">{customerPhoneForWO(detailWO)}</span>}</span></div>
                </div>
                <div>
                  <p className="mb-1 flex items-center gap-2 text-sm font-medium text-gray-700"><Car className="h-4 w-4 text-orange-600" /> Data Kendaraan <LockKeyhole className="ml-auto h-3.5 w-3.5 text-gray-400" /></p>
                  <div className="flex h-[42px] items-center rounded-lg border border-gray-300 bg-gray-100 px-3 text-sm text-gray-700"><span className="min-w-0 truncate"><strong>{detailWO.plateNumber}</strong><span className="ml-2 text-xs text-gray-500">{detailWO.vehicleInfo}</span></span></div>
                </div>
                <div>
                  <p className="mb-1 block text-sm font-medium text-gray-700">Tanggal &amp; Waktu</p>
                  <div className="grid grid-cols-[minmax(0,1fr)_108px] gap-2"><div className="flex h-[42px] items-center rounded-lg border border-gray-300 bg-gray-50 px-3 text-sm font-medium text-gray-700">{detailWO.date}</div><div className="flex h-[42px] items-center rounded-lg border border-gray-300 bg-gray-50 px-3 text-sm font-medium text-gray-700">{detailWO.transactionTime?.slice(0, 5) || '-'}</div></div>
                </div>
              </div>
              <div className="rounded border border-gray-200 bg-white p-3">
                <div className="mb-2 flex items-center gap-2">
                  <button type="button" disabled={!canEditWorkOrderInActiveBranch(detailWO) || detailWO.status === 'Closed' || Boolean(detailWO.invoiceId)} onClick={() => handleOpenModal(detailWO, true)} className="relative max-w-xl flex-1 text-left disabled:cursor-default"><span className="flex h-10 w-full items-center rounded-lg border border-gray-300 bg-white py-2.5 pl-3 pr-10 text-sm text-gray-500">Cari/Pilih Barang dan Jasa</span><Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /></button>
                  <strong className="ml-auto shrink-0 text-sm text-gray-700">{detailWO.services.length} Barang/Jasa</strong>
                </div>
                <div className="app-table-scroll overflow-hidden rounded border border-gray-200">
                <div className="divide-y divide-gray-100 sm:hidden">
                  {detailWO.services.filter(service => !isPackageMemberService(service)).map(service => (
                    <div key={service.id} className="flex items-center justify-between px-4 py-3 text-sm">
                      <button type="button" onClick={() => openLinkedItem(service)} className="min-w-0 text-left text-blue-700 hover:underline"><strong>{serviceReceiptName(service)}</strong> <span className="text-gray-500">×{service.qty}</span></button>
                      <span className="font-medium">Rp {(service.price * service.qty).toLocaleString('id-ID')}</span>
                    </div>
                  ))}
                </div>
                <table className="hidden w-full min-w-[720px] text-sm sm:table">
                  <thead className="bg-slate-600 text-xs uppercase text-white"><tr><th className="w-12 px-3 py-2.5 text-center">No</th><th className="px-3 py-2.5 text-left">Nama Barang/Jasa</th><th className="w-40 px-3 py-2.5 text-left">Barcode / Kode</th><th className="w-24 px-3 py-2.5 text-center">Qty</th><th className="w-40 px-3 py-2.5 text-right">Harga</th><th className="w-40 px-3 py-2.5 text-right">Total Harga</th><th className="w-14 px-3 py-2.5 text-center">Aksi</th></tr></thead>
                  <tbody className="divide-y divide-gray-100">
                    {detailWO.services.length > 0 ? detailWO.services.map((service, index) => {
                      if (isPackageMemberService(service)) return null;
                      const members = isPackageHeaderService(service) ? packageMembersAfterService(detailWO.services, index) : [];
                      return <tr key={service.id} className={members.length ? 'bg-purple-50' : 'hover:bg-blue-50/40'}><td className="px-3 py-2.5 text-center text-xs text-gray-400">{detailWO.services.slice(0, index).filter(row => !isPackageMemberService(row)).length + 1}</td><td className="px-3 py-2.5"><button type="button" onClick={() => openLinkedItem(service)} className="block max-w-full text-left hover:underline"><strong className="text-blue-700">{serviceReceiptName(service)}</strong><span className="block font-mono text-[10px] text-blue-500">{serviceItemCode(service)}</span></button>{members.length > 0 && <div className="mt-1 space-y-0.5 border-l-2 border-purple-200 pl-2 text-[10px] text-purple-700">{members.map(member => <button type="button" key={member.id} onClick={() => openLinkedItem(member)} className="block max-w-full text-left hover:underline"><span className="font-mono text-purple-500">{serviceItemCode(member)}</span> · {serviceReceiptName(member)} ×{member.qty}</button>)}</div>}</td><td className="px-3 py-2.5 font-mono text-xs text-gray-600"><button type="button" onClick={() => openLinkedItem(service)} className="hover:text-blue-700 hover:underline">{serviceBarcodeOrCode(service)}</button></td><td className="px-3 py-2.5 text-center">{service.qty}</td><td className="px-3 py-2.5 text-right">Rp {service.price.toLocaleString('id-ID')}</td><td className="px-3 py-2.5 text-right font-semibold">Rp {(service.price * service.qty).toLocaleString('id-ID')}</td><td className="px-3 py-2.5 text-center">{canEditWorkOrderInActiveBranch(detailWO) && detailWO.status !== 'Closed' && !detailWO.invoiceId && <button type="button" onClick={() => handleOpenModal(detailWO, true)} className="rounded p-1.5 text-blue-600 hover:bg-blue-50" title="Edit layanan"><Edit className="h-4 w-4" /></button>}</td></tr>;
                    }) : <tr><td colSpan={7} className="h-40 text-center text-sm text-gray-400">Belum ada layanan atau barang.</td></tr>}
                  </tbody>
                </table></div>
              </div>
              <div className="grid items-stretch gap-3 md:grid-cols-[minmax(0,1fr)_minmax(260px,340px)]">
                <section className="min-h-[104px] rounded border border-gray-300 bg-white px-4 py-3 text-sm text-gray-700">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <h4 className="font-semibold text-gray-900">Catatan</h4>
                    {canEditWorkResult(detailWO) && (
                      <button type="button" onClick={() => openWorkResultEditor(detailWO)} className="inline-flex items-center gap-1 rounded border border-blue-200 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50">
                        <Edit className="h-3.5 w-3.5" /> Edit
                      </button>
                    )}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="min-w-0"><span className="block text-xs font-semibold text-gray-500">Keluhan</span><p className="mt-0.5 whitespace-pre-wrap break-words">{detailWO.description?.trim() || '— Belum diisi'}</p></div>
                    <div className="min-w-0 border-t border-gray-100 pt-2 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0"><span className="block text-xs font-semibold text-gray-500">Keterangan Servis</span><p className="mt-0.5 whitespace-pre-wrap break-words">{detailWO.findings?.trim() || detailWO.notes?.trim() || '— Belum diisi'}</p>{diagnosisMeasurementLabel(detailWO) && <p className="mt-1 text-xs font-semibold text-cyan-700">{diagnosisMeasurementLabel(detailWO)}</p>}</div>
                  </div>
                </section>
                <section className="flex min-h-[104px] flex-col justify-between rounded border border-gray-300 bg-white px-4 py-3 shadow-sm">
                  <span className="text-sm font-medium text-gray-600">Total Estimasi ({detailWO.services.filter(service => !isPackageMemberService(service)).length} item)</span>
                  <strong className="text-right text-xl font-bold tabular-nums text-blue-700">Rp {detailWO.total.toLocaleString('id-ID')}</strong>
                </section>
              </div>
              <details className="rounded border border-gray-200 bg-white">
                <summary className="flex cursor-pointer list-none items-center gap-2 p-3 font-semibold text-gray-900">
                  <Clock3 className="h-5 w-5 text-blue-600" />
                  <span>Timeline WO</span>
                  {financialTimelineLoading && <span className="ml-auto text-xs text-gray-400">Memuat transaksi…</span>}
                </summary>
                <div className="relative mx-4 mb-4 ml-6 border-l-2 border-gray-200 pl-6">
                  {workOrderAuditTimeline(detailWO).map((event, index) => (
                    <div key={`${event.at}-${event.title}-${index}`} className="relative pb-5 last:pb-0">
                      <span className={`absolute -left-[31px] top-1 h-3 w-3 rounded-full ring-4 ring-white ${event.tone}`} />
                      <div className="flex items-start gap-2">
                        {event.linkedWoId && <GitBranch className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />}
                        <div><p className="font-semibold text-gray-900">{renderWorkOrderEventTitle(event)}</p><p className="text-sm text-gray-600">{event.description}</p><p className="mt-1 text-xs text-gray-400">{formatAuditTime(event.at)}</p></div>
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            </div>
            <div className="flex flex-shrink-0 flex-wrap justify-end gap-2 border-t border-gray-200 bg-gray-50 px-4 py-3 sm:px-6 sm:py-4 lg:hidden">
              {canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Register' && !detailWO.continuedToWoId && (
                <>
                  <button onClick={() => { handleOpenDiagnosis(detailWO); setDetailWO(null); }} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">{detailWO.services.length ? 'Edit Layanan' : '+ Tambah Layanan'}</button>
                  {detailWO.services.length > 0 && validBillingTotal(detailWO.total, detailWO.billingTreatment) && <button onClick={() => requestStartProcessing(detailWO)} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Setuju · Dikerjakan</button>}
                </>
              )}
              {canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Proses' && (
                <>
                  <button onClick={() => { handleOpenModal(detailWO, true); setDetailWO(null); }} className="rounded-lg border border-blue-300 bg-white px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50">Tambah/Edit Layanan</button>
                  <button onClick={() => openCompletionModal(detailWO)} className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700">Tandai Selesai</button>
                  <button
                    onClick={() => { requestStatusChange(detailWO, 'Closed'); setDetailWO(null); }}
                    className="rounded-lg border border-red-700 bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-700"
                    style={{ backgroundColor: '#dc2626', borderColor: '#b91c1c', color: '#ffffff' }}
                  >
                    Batalkan Pekerjaan
                  </button>
                </>
              )}
              {hasPermission('invoice:create') && canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Selesai' && !detailWO.invoiceId && validBillingTotal(detailWO.total, detailWO.billingTreatment) && (
                <button onClick={() => { handleOpenInvoiceModal(detailWO); setDetailWO(null); }} className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700">Buat Faktur</button>
              )}
              {canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Selesai' && !detailWO.invoiceId && (
                <button onClick={() => { requestStatusChange(detailWO, 'Closed'); setDetailWO(null); }} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700">Batalkan / Lost Sales</button>
              )}
              {canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Closed' && !detailWO.continuedToWoId && hasPermission('wo:create') && (
                <button onClick={() => setLostSalesFollowUp(detailWO)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Tindak Lanjut</button>
              )}
              {canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Register' && <button onClick={() => { handleOpenModal(detailWO); setDetailWO(null); }} className="rounded-lg border border-blue-300 bg-white px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50">Edit WO</button>}
              {canShowAdminRowActions && canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Closed' && !detailWO.invoiceId && <button onClick={() => { handleOpenModal(detailWO); setDetailWO(null); }} className="rounded-lg border border-blue-300 bg-white px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50">Koreksi Customer/Kendaraan</button>}
              <button onClick={() => closeDetailTab(detailWO.id)} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100">Tutup</button>
              {canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Selesai' && !detailWO.invoiceId && (
                <button onClick={() => { const selected = detailWO; setDetailWO(null); void handleReopenCompletedWorkOrder(selected); }} className="inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border border-orange-300 bg-white text-orange-700 hover:bg-orange-50" title="Kembali ke Dikerjakan" aria-label={`Kembalikan ${detailWO.woNumber} ke Dikerjakan`}><Undo2 className="h-5 w-5" /></button>
              )}
              {canEditWorkOrderInActiveBranch(detailWO) && detailWO.status === 'Register' && !detailWO.continuedToWoId && (
                <button
                  onClick={() => { requestStatusChange(detailWO, 'Closed'); setDetailWO(null); }}
                  className="rounded-lg border border-red-700 bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-700"
                  style={{ backgroundColor: '#dc2626', borderColor: '#b91c1c', color: '#ffffff' }}
                >
                  Lost Sales
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      <AccurateNotificationDialog
        open={Boolean(accurateDialog)}
        title={accurateDialog?.title || 'Terjadi Permasalahan pada Pemrosesan'}
        confirmLabel={accurateDialog?.confirmLabel}
        cancelLabel={accurateDialog?.cancelLabel}
        destructive={accurateDialog?.destructive}
        onClose={() => respondToAccurateDialog(false)}
        onConfirm={() => respondToAccurateDialog(true)}
      >
        <p>{accurateDialog?.message}</p>
      </AccurateNotificationDialog>

      <AccurateNotificationDialog
        open={Boolean(accuratePrompt)}
        title={accuratePrompt?.title || 'Masukkan Keterangan'}
        confirmLabel={accuratePrompt?.confirmLabel || 'Lanjutkan'}
        cancelLabel="Batal"
        inputLabel={accuratePrompt?.label}
        inputValue={accuratePrompt?.value}
        inputPlaceholder={accuratePrompt?.placeholder}
        confirmDisabled={!accuratePrompt?.value.trim()}
        onInputChange={(value) => setAccuratePrompt(current => current ? { ...current, value } : current)}
        onClose={() => respondToAccuratePrompt(false)}
        onConfirm={() => respondToAccuratePrompt(true)}
      >
        <p>{accuratePrompt?.message}</p>
      </AccurateNotificationDialog>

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
      {processingIssues.length > 0 && entryGuidanceOnly && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-labelledby="wo-entry-guidance-title">
          <div className="w-full max-w-2xl overflow-hidden rounded-md bg-white shadow-2xl">
            <header className="flex items-center justify-between bg-[#0d3264] px-5 py-3 text-white">
              <div className="flex items-center gap-3"><ClipboardList className="h-5 w-5"/><h3 id="wo-entry-guidance-title" className="font-semibold">Lengkapi Data Servis</h3></div>
              <button type="button" onClick={closeProcessingIssues} className="rounded p-1 hover:bg-white/10" aria-label="Tutup arahan"><X className="h-5 w-5"/></button>
            </header>
            <div className="grid gap-5 px-6 py-5 sm:grid-cols-[88px_minmax(0,1fr)]">
              <div className="flex items-start justify-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-50 text-amber-500"><AlertTriangle className="h-11 w-11 stroke-[2.25]"/></div>
              </div>
              <div>
                <p className="text-base font-medium text-slate-900">Sebelum melanjutkan, silakan lengkapi data berikut:</p>
                <ol className="relative mt-3 space-y-2 before:absolute before:bottom-4 before:left-4 before:top-4 before:border-l-2 before:border-dashed before:border-blue-200">
                  {[
                    { issue: 'Pelanggan harus diisi', label: 'Pilih Pelanggan', complete: Boolean(formData.customerRefId) },
                    { issue: 'Kendaraan harus diisi', label: 'Pilih Kendaraan', complete: Boolean(formData.vehicleRefId) },
                    { issue: 'Keluhan pelanggan harus diisi', label: 'Isi Keluhan Pelanggan', complete: Boolean(formData.description.trim()) },
                  ].map((step, index) => (
                    <li key={step.issue} className="relative flex items-center gap-3">
                      <span className={`relative z-10 grid h-8 w-8 flex-shrink-0 place-items-center rounded-full border text-sm font-bold ${step.complete ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : processingIssues.includes(step.issue) ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-gray-200 bg-gray-50 text-gray-400'}`}>{step.complete ? <CheckCircle2 className="h-4 w-4"/> : index + 1}</span>
                      <span className={`text-base ${step.complete ? 'text-emerald-700' : 'text-slate-900'}`}>{step.label}</span>
                    </li>
                  ))}
                </ol>
                <div className="mt-4 flex items-center gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-slate-900">
                  <CircleAlert className="h-5 w-5 flex-shrink-0 text-amber-500" />
                  <span>{entryGuidanceMessage}</span>
                </div>
              </div>
            </div>
            <footer className="flex justify-end border-t border-gray-200 px-5 py-3">
              <button type="button" autoFocus onClick={closeProcessingIssues} className="h-9 min-w-24 rounded border border-blue-500 bg-white px-5 text-sm font-semibold text-blue-700 hover:bg-blue-50">Tutup</button>
            </footer>
          </div>
        </div>
      )}
      {processingIssues.length > 0 && !entryGuidanceOnly && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-labelledby="processing-issues-title">
          <div className="w-full max-w-2xl overflow-hidden rounded-md bg-white shadow-2xl">
            <header className="flex items-center justify-between bg-[#0d3264] px-5 py-3 text-white">
              <div className="flex items-center gap-3"><AlertTriangle className="h-5 w-5"/><h3 id="processing-issues-title" className="font-semibold">Terjadi Permasalahan pada Pemrosesan</h3></div>
              <button type="button" onClick={closeProcessingIssues} className="rounded p-1 hover:bg-white/10" aria-label="Tutup"><X className="h-5 w-5"/></button>
            </header>
            <div className="grid gap-5 px-6 py-5 sm:grid-cols-[88px_minmax(0,1fr)]">
              <div className="flex items-start justify-center"><div className="flex h-16 w-16 items-center justify-center rounded-lg border-2 border-red-700 bg-red-500 text-white shadow"><X className="h-11 w-11 stroke-[4]"/></div></div>
              <div><p className="text-lg text-gray-900">Silakan perbaiki permasalahan berikut ini:</p><ul className="mt-2 list-disc space-y-1 pl-6 text-base text-red-700">{processingIssues.map(issue => <li key={issue}>{issue}</li>)}</ul></div>
            </div>
            <footer className="flex items-center justify-between px-5 pb-4">
              <button type="button" onClick={() => void navigator.clipboard.writeText(processingIssues.map(issue => `• ${issue}`).join('\n'))} className="inline-flex items-center gap-2 rounded border border-blue-300 bg-white px-5 py-2.5 font-medium text-blue-700 hover:bg-blue-50"><Copy className="h-4 w-4"/>Salin</button>
              <button type="button" autoFocus onClick={closeProcessingIssues} className="rounded bg-[#1f4fa3] px-7 py-2.5 font-semibold text-white hover:bg-blue-800">OK</button>
            </footer>
          </div>
        </div>
      )}
      {/* Data Baru / Edit: subtab penuh pada desktop, modal pada mobile */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/50 p-0 sm:items-center sm:p-4 lg:static lg:z-auto lg:block lg:bg-transparent lg:px-0 lg:pb-3 lg:pt-0">
          <div className="flex h-[100dvh] max-h-[100dvh] w-full max-w-3xl flex-col overflow-hidden rounded-none bg-white shadow-2xl sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:rounded-xl lg:block lg:h-auto lg:max-h-none lg:max-w-none lg:overflow-visible lg:rounded-md lg:border lg:border-gray-200 lg:bg-[var(--app-canvas)] lg:shadow-sm">
            <div className="z-30 flex flex-shrink-0 items-start justify-between border-b border-gray-200 bg-white px-3 py-2.5 sm:rounded-t-xl sm:px-6 sm:py-4 lg:hidden">
              <div data-wo-mobile-identity className="min-w-0 pr-3">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <h3 className="break-words text-base font-bold leading-tight text-gray-900 sm:text-lg">
                    {diagnosisMode && editingWO ? `DIAGNOSA ${editingWO.woNumber}` : editingWO ? editingWO.woNumber : 'Register Baru'}
                  </h3>
                  {editingWO && <span data-wo-mobile-status-lamp className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${isTransferredWorkOrder(editingWO) ? 'bg-violet-100 text-violet-700' : statusLabel(editingWO.status) === 'Lost Sales' ? 'bg-rose-100 text-rose-700' : editingWO.status === 'Selesai' ? 'bg-emerald-100 text-emerald-700' : editingWO.status === 'Proses' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-700'}`}><span aria-hidden="true" className={`h-2 w-2 rounded-full ${statusLampColors[editingWO.status] || 'bg-slate-400'}`} />{workOrderDocumentStatus(editingWO)}</span>}
                </div>
                <p data-wo-mobile-context className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 text-[11px] leading-tight text-gray-500 sm:text-sm">
                  <span>{data.branches.find(branch => branch.id === (editingWO?.branchId || resolveBranchId()))?.name || selectedBranchLabel}</span>
                  {editingWO && <><span aria-hidden="true">•</span><span>{editingWO.technicianName || formData.technicianName || 'Teknisi belum dipilih'}</span></>}
                </p>
              </div>
              <button
                onClick={() => { void requestCloseEditor(); }}
                aria-label="Tutup editor Work Order"
                className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-lg transition-colors hover:bg-gray-100"
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            <div className={`${ui.childBar} !static !z-20 lg:!hidden`}>
              <button type="button" onClick={requestCloseEditor} className={ui.childListTab} title="Daftar Order Kerja" aria-label="Kembali ke daftar Order Kerja">
                <ListPlus className="h-5 w-5" />
              </button>
              <button type="button" className={`${ui.childTabActive} min-w-0 max-w-[260px] gap-2 px-5 text-sm`}>
                {diagnosisMode && editingWO ? 'Diagnosa' : editingWO ? 'Rincian WO' : 'Data Baru'}
                <X className="ml-1 h-4 w-4 flex-shrink-0" onClick={(event) => { event.stopPropagation(); requestCloseEditor(); }} />
              </button>
              <div className="ml-auto flex h-10 items-center border-b-0 px-2">
                <button type="button" title="Cetak Order Kerja" aria-label="Cetak Order Kerja" onClick={printEditorWorkOrder} className="mr-2 grid h-8 w-10 place-items-center rounded border bg-white text-gray-700"><Printer className="h-4 w-4" /></button>
                <button type="button" onClick={() => window.open('/help?article=alur-order-kerja', '_blank')} className="flex h-8 w-10 items-center justify-center rounded bg-amber-500 text-white" title="Panduan Work Order" aria-label="Panduan Work Order"><Lightbulb className="h-4 w-4" /></button>
              </div>
            </div>

            <form id="work-order-entry-form" data-wo-ui-standard={WORK_ORDER_UI_STANDARD_VERSION} onSubmit={handleSubmit} className="relative min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 pb-5 sm:space-y-6 sm:p-6 lg:max-h-[calc(100dvh-150px)] lg:space-y-3 lg:overflow-y-auto lg:bg-[var(--app-canvas)] lg:p-2 lg:pr-[104px]">
              <AccurateFormActionRail
                ariaLabel="Aksi Work Order"
                className="absolute bottom-4 right-4 top-4 z-50 hidden gap-1.5 lg:flex [&>button:first-child]:mb-1.5 [&>div]:mt-1.5"
                save={{
                  type: 'button',
                  form: 'work-order-entry-form',
                  onClick: () => {
                    diagnosisSubmitAction.current = 'save';
                    void handleSubmit();
                  },
                  disabled: workOrderViewOnly || (editingWO ? !editorHasUnsavedChanges : isAutoRegistering),
                  title: editingWO
                    ? (editorHasUnsavedChanges ? 'Simpan & Tutup Work Order' : 'Simpan (belum ada perubahan)')
                    : 'Register Work Order',
                }}
                print={{
                  onClick: () => setOpenActionRailMenu(openActionRailMenu === 'print' ? '' : 'print'),
                  title: 'Cetak / simpan sebagai',
                }}
                attachment={{
                  disabled: true,
                  title: 'Lampiran belum tersedia untuk Work Order',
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
                        : 'Hapus Work Order',
                } : undefined}
              />
              {openActionRailMenu && <button type="button" aria-label="Tutup menu aksi" onClick={() => setOpenActionRailMenu('')} className="fixed inset-0 z-[55] cursor-default" />}
              {openActionRailMenu === 'print' && (
                <div className="absolute right-[104px] top-[74px] z-[60] w-56 rounded border border-slate-300 bg-white py-1 text-sm shadow-xl">
                  <button type="button" onClick={printEditorWorkOrder} className="block w-full px-3 py-2 text-left hover:bg-blue-50">Cetak Work Order (A4)</button>
                  <button type="button" onClick={printEditorQuotation} className="block w-full px-3 py-2 text-left hover:bg-blue-50">Cetak Penawaran (A4)</button>
                  <button type="button" onClick={printEditorWorkOrder} className="block w-full px-3 py-2 text-left hover:bg-blue-50">Simpan sebagai PDF</button>
                  {editingWO && <button type="button" onClick={() => { setOpenActionRailMenu(''); shareWorkOrderToWhatsApp(editingWO); }} className="block w-full px-3 py-2 text-left hover:bg-blue-50">Bagikan Work Order</button>}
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
              {/* Blok simpan jika masih Semua Cabang */}
              {currentBranchId === 'ALL' && !editingWO && (
                <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 flex items-start gap-3">
                  <Building2 className="h-5 w-5 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-bold text-amber-800">Pilih cabang aktif dulu</p>
                    <p className="text-xs text-amber-700 mt-0.5">
                      Anda sedang dalam mode <strong>Semua Cabang</strong>. WO tidak bisa disimpan tanpa cabang tertentu.
                      Tutup form ini, pilih cabang di header (Perintis / Cakalang / Mamuju), lalu buat WO baru.
                    </p>
                  </div>
                </div>
              )}
              {diagnosisMode && editingWO ? (
                <div className="space-y-3">
                  <div className="relative grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm md:grid-cols-2">
                    <div><span className="block text-xs font-semibold uppercase text-slate-500">Pelanggan</span><strong>{selectedCustomer?.name || editingWO.customerName}</strong><span className="ml-2 text-slate-500">{customerPhoneForWO(editingWO)}</span></div>
                    <div><span className="block text-xs font-semibold uppercase text-slate-500">Tanggal masuk</span><strong>{editingWO.date}</strong></div>
                    <div><span className="block text-xs font-semibold uppercase text-slate-500">Kendaraan</span><strong>{editingWO.vehicleInfo}</strong><span className="ml-2 font-mono text-blue-700">{editingWO.plateNumber}</span></div>
                    <div className="md:col-span-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2"><span className="block text-xs font-semibold uppercase text-blue-600">Keluhan awal</span><strong className="mt-0.5 block whitespace-pre-wrap text-slate-900">{editingWO.description || '-'}</strong></div>
                  </div>
                </div>
              ) : <>
              {/* Baris utama Accurate: pelanggan + kendaraan; kelompok tanggal dirapatkan ke kanan dengan urutan tanggal, edit, waktu. */}
              <div className="grid grid-cols-1 items-start gap-2 lg:w-full lg:grid-cols-[85px_minmax(0,324px)_minmax(0,260px)_minmax(16px,1fr)_64px_142px_132px] lg:gap-x-1">
                {customerVehicleLocked && editingWO && (
                  <div data-wo-registered-identity className="grid grid-cols-2 gap-2 lg:hidden">
                    <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500"><span>Pelanggan</span><LockKeyhole className="h-3.5 w-3.5" /></div>
                      <p className="mt-1 truncate text-sm font-bold text-slate-900">{selectedCustomer?.name || formData.customerName || editingWO.customerName}</p>
                      <p className="truncate text-[11px] text-slate-500">{selectedCustomer?.phone || customerPhoneForWO(editingWO) || '-'}</p>
                    </section>
                    <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500"><span>Kendaraan</span><LockKeyhole className="h-3.5 w-3.5" /></div>
                      <p className="mt-1 truncate font-mono text-sm font-bold text-slate-900">{formatPlateNumber(formData.plateNumber || editingWO.plateNumber)}</p>
                      <p className="truncate text-[11px] text-slate-500">{formData.vehicleInfo || editingWO.vehicleInfo || '-'}</p>
                    </section>
                  </div>
                )}
                <label className={`items-center gap-2 text-sm font-medium text-gray-700 lg:col-start-1 lg:row-start-1 lg:self-center ${customerVehicleLocked && editingWO ? 'hidden lg:flex' : 'flex'}`}>
                  <User className="h-4 w-4 text-blue-600 lg:hidden" />
                  Pelanggan <span className="text-red-500">*</span>
                </label>
                <div className={`min-w-0 lg:col-start-2 lg:row-start-1 ${customerVehicleLocked && editingWO ? 'hidden lg:block' : ''}`}>
                <CustomerPicker
                  value={formData.customerRefId}
                  onChange={handleCustomerSelect}
                  onVehicleSelect={handleVehicleSelect}
                  onNewCustomerCreated={handleNewCustomerCreated}
                  disabled={customerVehicleLocked}
                  savedName={formData.customerName}
                  selectedAction={!customerVehicleLocked && !showQuickContact ? (
                    <button type="button" onClick={() => setShowQuickContact(true)} className="grid h-6 w-6 place-items-center rounded text-blue-600 hover:bg-blue-100 hover:text-blue-800" title="Tambah kontak" aria-label="Tambah kontak">
                      <Plus className="h-4 w-4" />
                    </button>
                  ) : undefined}
                />
                </div>
                <label className={`items-center gap-2 text-sm font-medium text-gray-700 lg:hidden ${customerVehicleLocked && editingWO ? 'hidden' : 'flex'}`}>
                  <Car className="h-4 w-4 text-orange-600" />
                  Kendaraan <span className="text-red-500">*</span>
                </label>
                <div className={`min-w-0 lg:col-start-3 lg:row-start-1 ${customerVehicleLocked && editingWO ? 'hidden lg:block' : ''}`}>
                <VehiclePicker
                  customer={selectedCustomer}
                  value={formData.vehicleRefId}
                  onChange={handleVehicleSelect}
                  onNewVehicleCreated={handleNewVehicleCreated}
                  locked={customerVehicleLocked}
                />
                </div>
                <label className="hidden self-center text-right text-sm font-medium text-gray-700 lg:col-start-5 lg:row-start-1 lg:block">
                  Tanggal <span className="text-red-500">*</span>
                </label>
                <div className="hidden lg:col-start-6 lg:row-start-1 lg:block">
                  <IndonesianDateInput required max={localDateKey()} disabled={!woDateUnlocked} lockedAppearance={!woDateUnlocked} value={formData.date} onChange={date=>setFormData({...formData,date})} className="h-[42px] w-full text-sm"/>
                </div>
                <div className="hidden grid-cols-[42px_82px] justify-end gap-2 lg:col-start-7 lg:row-start-1 lg:grid">
                  <button
                    type="button"
                    onClick={() => hasPermission('wo:backdate') ? setWoDateUnlocked(value => {
                      const next = !value;
                      if (!next) setFormData(current => ({ ...current, date: localDateKey(), transactionTime: localTimeKey() }));
                      return next;
                    }) : showAccurateNotice('Anda tidak memiliki hak Ubah Tanggal/Waktu WO.')}
                    className={`inline-flex h-[42px] w-[42px] items-center justify-center rounded-lg border transition-colors ${woDateUnlocked ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-300 bg-white text-blue-600 hover:bg-blue-50'}`}
                    title={woDateUnlocked ? 'Kunci ke tanggal dan waktu sekarang' : 'Buka tanggal dan waktu mundur'}
                    aria-label={woDateUnlocked ? 'Kunci tanggal dan waktu WO' : 'Buka tanggal dan waktu mundur'}
                  >
                    {woDateUnlocked ? <LockKeyhole className="h-4 w-4" /> : <CalendarClock className="h-4 w-4" />}
                  </button>
                  <input
                    type="time"
                    required
                    disabled={!woDateUnlocked}
                    value={formData.transactionTime}
                    onChange={(e) => setFormData({ ...formData, transactionTime: e.target.value })}
                    className={`h-[42px] w-full rounded-lg border border-gray-400 bg-white px-2 text-sm text-gray-900 outline-none focus:ring-1 focus:ring-blue-500 ${!woDateUnlocked ? 'app-locked-field' : ''}`}
                    aria-label="Waktu WO desktop"
                  />
                </div>
                {!isAutoRegisteredDraft && (
                  <>
                    <label className="self-center text-sm font-medium text-gray-700 lg:col-start-1 lg:row-start-2">
                      Keluhan customer <span className="text-red-500">*</span>
                    </label>
                    <div className="lg:col-span-2 lg:col-start-2 lg:row-start-2">
                      <ComplaintMultiSelect
                        value={formData.description}
                        options={complaintTemplates}
                        onChange={description => setFormData(previous => ({ ...previous, description }))}
                        onEditOptions={openComplaintEditor}
                      />
                    </div>
                    <div data-wo-inline-actions className="hidden items-center justify-end gap-1.5 lg:col-span-3 lg:col-start-5 lg:row-start-2 lg:flex">
                      {editingWO && !workOrderViewOnly && canEditWorkOrderInActiveBranch(editingWO) && (editingWO.status === 'Register' || editingWO.status === 'Proses' || (editingWO.status === 'Selesai' && !editingWO.invoiceId) || (editingWO.status === 'Closed' && !editingWO.continuedToWoId && hasPermission('wo:create'))) ? <details data-wo-action-menu className="group relative" onToggle={handleActionMenuToggle} onBlur={handleActionMenuBlur} onKeyDown={handleActionMenuKeyDown}>
                        <summary className={`${ui.documentAction} cursor-pointer list-none`}>
                          Proses <span className="text-xs transition-transform group-open:rotate-180">⌄</span>
                        </summary>
                        <div onClick={closeActionMenuAfterChoice} className="absolute right-0 z-50 mt-1 w-64 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-xl">
                          {editingWO.status === 'Register' && <><button type="button" disabled={!formData.services.length || !validBillingTotal(totalServices, formData.billingTreatment)} onClick={() => requestStartProcessing(editingWO, true)} className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:text-gray-300">Mulai Dikerjakan</button><button type="button" onClick={() => requestStatusChange(editingWO, 'Closed')} className="block w-full px-3 py-2 text-left text-sm font-medium text-rose-600 hover:bg-rose-50">Batalkan / Lost Sales</button></>}
                          {editingWO.status === 'Proses' && <><button type="button" onClick={() => openCompletionModal(editingWO)} className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-green-50 hover:text-green-700">Tandai Selesai</button><button type="button" onClick={() => requestStatusChange(editingWO, 'Closed')} className="block w-full px-3 py-2 text-left text-sm font-medium text-rose-600 hover:bg-rose-50">Batalkan Pekerjaan / Lost Sales</button></>}
                          {editingWO.status === 'Selesai' && !editingWO.invoiceId && <>{hasPermission('invoice:create') && <button type="button" onClick={() => handleOpenInvoiceFromEditor(editingWO)} className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-green-50 hover:text-green-700">Buat Faktur</button>}<button type="button" onClick={() => handleReopenCompletedWorkOrder(editingWO)} className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-700">Kembali ke Dikerjakan</button><button type="button" onClick={() => requestStatusChange(editingWO, 'Closed')} className="block w-full px-3 py-2 text-left text-sm font-medium text-rose-600 hover:bg-rose-50">Batalkan / Lost Sales</button></>}
                          {editingWO.status === 'Closed' && !editingWO.continuedToWoId && hasPermission('wo:create') && <button type="button" onClick={() => setLostSalesFollowUp(editingWO)} className="block w-full px-3 py-2 text-left text-sm font-medium text-blue-700 hover:bg-blue-50">Tindak Lanjut Lost Sales</button>}
                        </div>
                      </details> : !editingWO ? <button type="button" disabled title="Register WO terlebih dahulu" className={ui.documentAction}>Proses <span className="text-xs">⌄</span></button> : null}
                      {editingWO && <span data-wo-status-lamp title={`Status WO: ${workOrderDocumentStatus(editingWO)}`} className={`inline-flex h-9 min-w-[104px] items-center justify-center gap-2 rounded-md border px-3 text-xs font-semibold ${isTransferredWorkOrder(editingWO) ? 'border-violet-200 bg-violet-100 text-violet-800' : statusColors[editingWO.status] || statusColors.Register}`}><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full shadow-[0_0_0_3px_rgba(255,255,255,0.8)] ${statusLampColors[editingWO.status] || 'bg-slate-400'}`} />{workOrderDocumentStatus(editingWO)}</span>}
                    </div>
                  </>
                )}
                <div className="lg:hidden">
                  <div className="grid gap-1 lg:grid-cols-[130px_minmax(0,1fr)] lg:items-center">
                    <label className="block text-sm font-medium text-gray-700">
                      Tanggal &amp; Waktu <span className="text-red-500">*</span>
                    </label>
                    <div className="grid grid-cols-[minmax(0,1fr)_92px_40px] gap-2">
                    <IndonesianDateInput required max={localDateKey()} disabled={!woDateUnlocked} lockedAppearance={!woDateUnlocked} value={formData.date} onChange={date=>setFormData({...formData,date})} className="h-10 w-full text-sm"/>
                    <input
                      type="time"
                      required
                      disabled={!woDateUnlocked}
                      value={formData.transactionTime}
                      onChange={(e) => setFormData({ ...formData, transactionTime: e.target.value })}
                      className={`h-10 w-full rounded-lg border border-gray-400 bg-white px-2 text-sm text-gray-900 outline-none focus:ring-2 focus:ring-blue-500 ${!woDateUnlocked ? 'app-locked-field' : ''}`}
                      aria-label="Waktu WO"
                    />
                    <button
                      type="button"
                      onClick={() => hasPermission('wo:backdate') ? setWoDateUnlocked(value => {
                        const next = !value;
                        if (!next) setFormData(current => ({ ...current, date: localDateKey(), transactionTime: localTimeKey() }));
                        return next;
                      }) : showAccurateNotice('Anda tidak memiliki hak Ubah Tanggal/Waktu WO.')}
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors ${woDateUnlocked ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-300 bg-white text-blue-600 hover:bg-blue-50'}`}
                      title={woDateUnlocked ? 'Kunci ke tanggal dan waktu sekarang' : 'Buka tanggal dan waktu mundur'}
                      aria-label={woDateUnlocked ? 'Kunci tanggal dan waktu WO' : 'Buka tanggal dan waktu mundur'}
                    >
                      {woDateUnlocked ? <LockKeyhole className="h-4 w-4" /> : <Undo2 className="h-4 w-4" />}
                    </button>
                    </div>
                  </div>
                </div>
              </div>
              {showCustomerVehicleCorrectionForm && !customerVehicleCorrectionUnlocked && (
                <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 md:flex-row md:items-center">
                  <input
                    autoFocus
                    value={customerVehicleCorrectionReason}
                    onChange={(event) => setCustomerVehicleCorrectionReason(event.target.value)}
                    placeholder="Alasan koreksi customer/kendaraan *"
                    className="h-10 min-w-0 flex-1 rounded-lg border border-amber-300 bg-white px-3 text-sm outline-none focus:border-blue-500"
                  />
                  <button type="button" onClick={() => {
                    if (!customerVehicleCorrectionReason.trim()) return;
                    setCustomerVehicleCorrectionReason(customerVehicleCorrectionReason.trim());
                    setCustomerVehicleCorrectionUnlocked(true);
                    setShowCustomerVehicleCorrectionForm(false);
                  }} disabled={!customerVehicleCorrectionReason.trim()} className="h-10 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:bg-gray-300">Aktifkan Koreksi</button>
                  <button type="button" onClick={() => {
                    setShowCustomerVehicleCorrectionForm(false);
                    setCustomerVehicleCorrectionReason('');
                  }} className="h-10 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-600 hover:bg-gray-50">Batal</button>
                </div>
              )}
              {customerVehicleReady && !customerVehicleLocked && (selectedCustomerPeople.length > 0 || showQuickContact) && (
                <div className="space-y-2 lg:ml-[89px] lg:max-w-[891px]">
                  {selectedCustomerPeople.length > 0 && <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => selectVisitContact('')} className={`rounded-lg border px-3 py-2 text-xs ${!formData.driverContactId ? 'border-blue-500 bg-blue-50 font-semibold text-blue-700' : 'border-gray-200 bg-white text-gray-600'}`}>{primaryContact ? `★ ${primaryContact.name}` : 'Tanpa kontak'}</button>
                    {selectedCustomerPeople.filter(person => person.id !== selectedCustomer?.primaryContactId).map(person => <div key={person.id} className={`relative rounded-lg border ${formData.driverContactId === person.id ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-200 bg-white text-gray-600'}`}><button type="button" onClick={() => selectVisitContact(person.id)} className="min-w-24 px-3 py-2 pr-8 text-left text-xs"><strong className="block">{person.name}</strong><span>{person.relationshipLabel || person.phone || 'Kontak tambahan'}</span></button><button type="button" onClick={() => void deleteQuickContact(person.id)} disabled={quickContactDeletingId === person.id} title={`Hapus kontak ${person.name}`} aria-label={`Hapus kontak ${person.name}`} className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full text-red-500 hover:bg-red-50 hover:text-red-700 disabled:text-gray-300"><X className="h-3.5 w-3.5" /></button></div>)}
                  </div>}
                  {showQuickContact && <div className="grid gap-2 rounded-lg border border-blue-100 bg-blue-50/40 p-2 md:grid-cols-[1fr_1fr_1.4fr_auto_auto]">
                    <input autoFocus value={quickContact.name} onChange={event => setQuickContact(previous => ({ ...previous, name: event.target.value }))} placeholder="Nama kontak *" className="h-10 rounded-lg border border-gray-300 px-3 text-sm outline-none focus:border-blue-500" />
                    <input value={quickContact.phone} onChange={event => setQuickContact(previous => ({ ...previous, phone: event.target.value }))} placeholder="Nomor telepon" className="h-10 rounded-lg border border-gray-300 px-3 text-sm outline-none focus:border-blue-500" />
                    <input value={quickContact.description} onChange={event => setQuickContact(previous => ({ ...previous, description: event.target.value }))} placeholder="Keterangan: supir, owner, keuangan..." className="h-10 rounded-lg border border-gray-300 px-3 text-sm outline-none focus:border-blue-500" />
                    <button type="button" onClick={cancelQuickContact} disabled={quickContactSaving} className="h-10 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50">Batal</button>
                    <button type="button" onClick={() => void saveQuickContact()} disabled={!quickContact.name.trim() || quickContactSaving} className="h-10 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white disabled:bg-gray-300">{quickContactSaving ? 'Menyimpan...' : 'Simpan'}</button>
                  </div>}
                </div>
              )}
              {data.settings.security.requireBackdateReason !== false && formData.date < localDateKey() && (
                <div className="grid grid-cols-1 md:grid-cols-2"><span /><input required value={woBackdateReason} onChange={(e) => setWoBackdateReason(e.target.value)} placeholder="Alasan tanggal WO dimundurkan" className="w-full px-4 py-2.5 border border-amber-400 bg-amber-50 rounded-lg" /></div>
              )}

              </>}

              <div
                data-wo-document-shell
                className="relative min-h-0 bg-white sm:min-h-[320px] lg:ml-10 lg:border lg:border-gray-400 lg:bg-white lg:shadow-[0_2px_7px_rgba(15,23,42,0.18)]"
              >
              <AccurateDocumentSideTabs active={documentTab} onChange={setDocumentTab} showMobileLabels />
              {documentTab === 'details' && <div className="p-2.5 sm:p-3">
              {/* Layanan langsung tersedia pada WO baru; tetap dipakai saat diagnosa/edit pekerjaan. */}
              <div>
                {showServiceForm && (
                  <div ref={quickServicesRef} className="relative z-20 mb-3 sm:mb-4">
                    <div className="mb-2 flex items-center justify-between gap-3 sm:hidden">
                      <h4 className="text-sm font-bold text-gray-900">Detail Paket &amp; Jasa</h4>
                      <span className="text-[11px] font-medium text-gray-500">{formData.services.filter(service => !isPackageMemberService(service)).length} item</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={toggleQuickServices}
                        disabled={!editingWO || !customerVehicleReady || isAutoRegistering}
                        className={`inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border transition-colors ${showQuickServices ? 'border-amber-400 bg-amber-100 text-amber-600' : 'border-gray-300 bg-white text-gray-500 hover:border-amber-300 hover:text-amber-500'}`}
                        title={showQuickServices ? 'Sembunyikan Quick Select' : 'Tampilkan Quick Select'}
                      >
                        <Star className={`h-5 w-5 ${showQuickServices ? 'fill-amber-400' : ''}`} />
                      </button>
                      <div
                        className="relative flex-1"
                        onBlur={(event) => {
                          if (!event.currentTarget.contains(event.relatedTarget)) setServiceSearchFocused(false);
                        }}
                      >
                      <input
                        type="text"
                        value={serviceSearch}
                        onChange={(event) => {
                          setServiceSearch(event.target.value);
                          setServiceSearchFocused(true);
                        }}
                        onFocus={() => setServiceSearchFocused(true)}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter' || !serviceSearch.trim()) return;
                          event.preventDefault();
                          const query = serviceSearch.trim().toLowerCase();
                          const matchingItems = availableServiceItems.filter(item =>
                            item.code.toLowerCase().includes(query)
                            || (item.barcode || '').toLowerCase().includes(query)
                            || item.name.toLowerCase().includes(query)
                            || (item.receiptDescription || '').toLowerCase().includes(query)
                            || item.categoryName.toLowerCase().includes(query)
                          );
                          const selectedItem = matchingItems.find(item =>
                            item.code.toLowerCase() === query
                            || (item.barcode || '').toLowerCase() === query
                            || item.name.toLowerCase() === query
                          ) || matchingItems[0];
                          if (selectedItem) {
                            handleUseItem(selectedItem.id);
                            setServiceSearch('');
                            setServiceSearchFocused(false);
                          }
                        }}
                        autoFocus
                        disabled={!editingWO || !customerVehicleReady || isAutoRegistering}
                        placeholder={!editingWO ? 'Register WO terlebih dahulu untuk menambah barang/jasa' : customerVehicleReady ? (isAutoRegistering ? 'Meregistrasikan WO...' : 'Cari/Pilih Barang dan Jasa') : 'Pilih pelanggan dan kendaraan terlebih dahulu'}
                        className="w-full rounded-lg border border-blue-400 py-2.5 pl-3 pr-10 text-sm outline-none focus:ring-2 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:border-gray-300 disabled:bg-gray-100 disabled:text-gray-500"
                      />
                      {isServiceSearching ? (
                        <RefreshCw className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-blue-600" />
                      ) : (
                        <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                      )}
                      {serviceSearchFocused && serviceSearch.trim() && (
                        <div className="absolute -left-12 top-full z-50 mt-1 max-h-[min(18rem,42dvh)] w-[calc(100vw-2rem)] max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-lg border border-gray-200 bg-white shadow-2xl sm:left-0 sm:right-0 sm:w-auto sm:max-w-none">
                          {availableServiceItems.filter(item => {
                            const query = serviceSearch.toLowerCase().trim();
                            return item.code.toLowerCase().includes(query) || (item.barcode || '').toLowerCase().includes(query) || item.name.toLowerCase().includes(query) || (item.receiptDescription || '').toLowerCase().includes(query) || item.categoryName.toLowerCase().includes(query);
                          }).slice(0, 12).map(item => {
                            const added = isItemAdded(item.id);
                            return (
                              <button
                                key={item.id}
                                type="button"
                                disabled={added}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => {
                                  if (added) return;
                                  handleUseItem(item.id);
                                  setServiceSearch('');
                                  setServiceSearchFocused(false);
                                }}
                                className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-gray-100 px-3 py-2.5 text-left last:border-0 ${added ? 'cursor-not-allowed bg-green-50 opacity-60' : 'active:bg-blue-100 hover:bg-blue-50'}`}
                              >
                                <div className="min-w-0">
                                  <ItemSearchOption name={item.name} code={item.code} selected={added}/>
                                  {(() => {
                                    const badge = compatibilityBadge(item);
                                    return badge ? <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.className}`}>{badge.label}</span> : null;
                                  })()}
                                </div>
                                {added && <CheckCircle2 className="h-4 w-4 text-green-600" />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      </div>
                      {hasPermission('item:create') && (
                        <button type="button" disabled={!editingWO || !customerVehicleReady || isAutoRegistering} onClick={() => setShowQuickAddItem(true)} className="inline-flex h-10 w-10 flex-shrink-0 items-center justify-center gap-1 rounded-lg border border-green-300 text-sm font-medium text-green-700 hover:bg-green-50 disabled:cursor-not-allowed disabled:border-gray-200 disabled:text-gray-400 sm:w-auto sm:px-3">
                          <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Baru</span>
                        </button>
                      )}
                      {!editingWO && <strong className="hidden shrink-0 text-sm text-gray-700 lg:block">{formData.services.filter(service => !isPackageMemberService(service)).length} Barang/Jasa</strong>}
                    </div>
                    {showQuickServices && (
                      <div className="mt-2 flex flex-wrap gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2">
                        {availableServiceItems.filter(item => item.isQuickService).map(item => {
                          const added = isItemAdded(item.id);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              disabled={added}
                              onClick={() => selectQuickService(item.id)}
                              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold ${added ? 'cursor-not-allowed border-green-200 bg-green-100 text-green-700 opacity-60' : 'border-amber-300 bg-white text-gray-700 hover:bg-amber-100'}`}
                            >
                              {added ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />}
                              {item.name}
                            </button>
                          );
                        })}
                        {availableServiceItems.filter(item => item.isQuickService).length === 0 && (
                          <span className="px-2 py-1 text-xs italic text-gray-500">Belum ada Barang/Jasa favorit.</span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {false && showServiceForm && (
                  <div className="mb-4 overflow-hidden rounded-xl border border-blue-200 bg-white shadow-sm">
                    <div className="border-b border-blue-100 bg-blue-50 p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="flex items-center gap-2 text-sm font-semibold text-blue-900">
                            <ListPlus className="h-4 w-4" /> Pilih beberapa layanan
                          </p>
                          <p className="mt-0.5 text-xs text-blue-700">Klik favorit atau tombol Tambah. Item yang sudah dipilih tidak dapat ditambahkan dua kali.</p>
                        </div>
                        {hasPermission('item:create') && (
                          <button
                            type="button"
                            onClick={() => setShowQuickAddItem(true)}
                            className="inline-flex flex-shrink-0 items-center justify-center gap-1 rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white shadow-sm hover:bg-green-700"
                            title="Tambah barang/jasa baru"
                          >
                            <Plus className="h-4 w-4" /> Barang/Jasa Baru
                          </button>
                        )}
                      </div>

                      {/* Favorit: sekali klik langsung masuk */}
                      <div className="mt-3">
                        <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-blue-800">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" /> Favorit
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {availableServiceItems.filter(item => item.isQuickService).map(item => {
                            const added = isItemAdded(item.id);
                            return (
                              <button
                                key={item.id}
                                type="button"
                                disabled={added}
                                onClick={() => handleUseItem(item.id)}
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
                                  added
                                    ? 'cursor-not-allowed border-green-200 bg-green-100 text-green-700'
                                    : item.type === 'Group'
                                    ? 'border-purple-200 bg-purple-50 text-purple-700 hover:border-purple-400 hover:bg-purple-100'
                                    : 'border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-400 hover:bg-amber-100'
                                }`}
                              >
                                {added ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                                {item.name}
                              </button>
                            );
                          })}
                          {availableServiceItems.filter(item => item.isQuickService).length === 0 && (
                            <span className="text-xs italic text-gray-400">Belum ada layanan favorit.</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Search */}
                    <div className="border-b border-gray-200 p-3">
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                        <input
                          type="text"
                          value={serviceSearch}
                          onChange={(e) => setServiceSearch(e.target.value)}
                          placeholder="Cari kode, barcode, nama, kategori, atau jenis…"
                          className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>

                    {/* Master service table */}
                    <div className="app-table-scroll max-h-64 overflow-auto">
                      <table className="min-w-[650px] w-full text-sm">
                        <thead className="sticky top-0 z-[1] bg-gray-100 text-xs text-gray-600">
                          <tr>
                            <th className="w-12 px-3 py-2 text-center font-medium">Fav</th>
                            <th className="px-3 py-2 text-left font-medium">Kode</th>
                            <th className="px-3 py-2 text-left font-medium">Barang / Jasa</th>
                            <th className="px-3 py-2 text-left font-medium">Jenis</th>
                            <th className="px-3 py-2 text-right font-medium">Harga</th>
                            <th className="w-24 px-3 py-2 text-center font-medium">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {availableServiceItems
                            .filter(item => {
                              const q = serviceSearch.toLowerCase().trim();
                              return !q || item.code.toLowerCase().includes(q) || (item.barcode || '').toLowerCase().includes(q) || item.name.toLowerCase().includes(q) || (item.receiptDescription || '').toLowerCase().includes(q) || item.type.toLowerCase().includes(q) || item.categoryName.toLowerCase().includes(q);
                            })
                            .map(item => {
                              const added = isItemAdded(item.id);
                              return (
                                <tr key={item.id} className={added ? 'bg-green-50/70' : 'hover:bg-blue-50/50'}>
                                  <td className="px-3 py-2 text-center">
                                    <Star className={`mx-auto h-4 w-4 ${item.isQuickService ? 'fill-amber-400 text-amber-500' : 'text-gray-300'}`} />
                                  </td>
                                  <td className="px-3 py-2 font-mono text-xs text-gray-600">{item.code}</td>
                                  <td className="px-3 py-2">
                                    <p className="font-medium text-gray-900">{item.name}</p>
                                    <p className="text-[10px] text-gray-400">{item.categoryName}{item.type === 'Group' ? ` • ${item.groupMembers?.length || 0} komponen` : ''}</p>
                                  </td>
                                  <td className="px-3 py-2">
                                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                      item.type === 'Group' ? 'bg-purple-100 text-purple-700' :
                                      item.type === 'Jasa' ? 'bg-green-100 text-green-700' :
                                      item.type === 'Persediaan' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700'
                                    }`}>{item.type}</span>
                                  </td>
                                  <td className="px-3 py-2 text-right font-medium text-gray-900">Rp {item.sellingPrice.toLocaleString('id-ID')}</td>
                                  <td className="px-3 py-2 text-center">
                                    <button
                                      type="button"
                                      disabled={added}
                                      onClick={() => handleUseItem(item.id)}
                                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                        added ? 'cursor-not-allowed bg-green-100 text-green-700' : 'bg-blue-600 text-white hover:bg-blue-700'
                                      }`}
                                    >
                                      {added ? <><CheckCircle2 className="h-3.5 w-3.5" /> Dipilih</> : <><Plus className="h-3.5 w-3.5" /> Tambah</>}
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>

                    <div className="flex items-center justify-between border-t border-gray-200 bg-gray-50 px-4 py-2 text-xs text-gray-600">
                      <span>{formData.services.length} baris sudah dipilih</span>
                      <button type="button" onClick={() => setShowServiceForm(false)} className="font-semibold text-blue-600 hover:text-blue-800">Selesai Memilih</button>
                    </div>
                  </div>
                )}

                <>
                  <div data-wo-mobile-service-list className="space-y-2 sm:hidden">
                    {formData.services.length === 0 && (
                      <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-4 py-8 text-center text-sm text-gray-500">
                        Belum ada layanan atau barang.
                      </div>
                    )}
                    {formData.services.map((service, index) => {
                      const isGroupHeader = isPackageHeaderService(service);
                      const isGroupMember = isPackageMemberService(service);
                      if (isGroupMember) return null;
                      const packageMembers = isGroupHeader
                        ? formData.services.slice(index + 1).filter((candidate, memberIndex, following) => (
                            isPackageMemberService(candidate)
                            && following.slice(0, memberIndex).every(isPackageMemberService)
                          ))
                        : [];
                      const visibleIndex = formData.services.slice(0, index).filter(candidate => !isPackageMemberService(candidate)).length + 1;
                      return (
                        <div
                          key={service.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => openServiceEditor(service)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              openServiceEditor(service);
                            }
                          }}
                          title="Klik untuk membuka rincian barang atau jasa"
                          className={`cursor-pointer rounded-lg border p-2.5 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 ${isGroupHeader ? 'border-purple-200 bg-purple-50' : 'border-gray-200 bg-white hover:bg-blue-50/40'}`}
                        >
                          <div className="flex items-start gap-2">
                            <span className="mt-0.5 text-xs text-gray-400">{visibleIndex}</span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className={`break-words text-sm font-semibold ${isGroupHeader ? 'text-purple-700' : 'text-gray-900'}`}>{serviceReceiptName(service)}</p>
                                {isGroupHeader && <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[9px] font-medium text-purple-700">Harga Paket</span>}
                              </div>
                              {service.code && <p className="font-mono text-[10px] text-gray-400">{service.code}</p>}
                            </div>
                            <div className="ml-auto flex-shrink-0 text-right">
                              <p className="text-[9px] font-semibold uppercase text-gray-400">Subtotal</p>
                              <p className={`whitespace-nowrap text-xs font-bold ${isGroupHeader ? 'text-purple-700' : 'text-gray-900'}`}>Rp {(service.price * service.qty).toLocaleString('id-ID')}</p>
                            </div>
                          </div>
                          {packageMembers.length > 0 && (
                            <div className="mt-1.5 space-y-0.5 border-l-2 border-purple-200 pl-2 text-[10px] leading-4 text-slate-600">
                              {packageMembers.map(member => <p key={member.id}><span className="font-mono text-purple-500">{serviceItemCode(member)}</span> · {serviceReceiptName(member)} ×{member.qty}</p>)}
                            </div>
                          )}
                          <div className="mt-2 grid grid-cols-2 gap-2 border-t border-gray-200 pt-2 text-xs">
                            <span className="text-gray-500">Qty <strong className="ml-1 text-gray-800">{service.qty}</strong></span>
                            <span className="text-right text-gray-500">Harga <strong className={isGroupHeader ? 'ml-1 text-purple-700' : 'ml-1 text-gray-800'}>Rp {service.price.toLocaleString('id-ID')}</strong></span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div data-wo-items-table className="app-table-scroll hidden overflow-x-auto rounded border border-gray-400 bg-white shadow-[0_2px_7px_rgba(15,23,42,0.18)] sm:block lg:min-h-[calc(100dvh-520px)] [@media(min-width:1024px)_and_(min-height:820px)]:min-h-[calc(100dvh-400px)]">
                    <table className="min-w-[920px] w-full text-sm">
                      <thead className="bg-[var(--app-table-head)] text-xs uppercase text-white">
                        <tr>
                          <th className="w-10 px-3 py-2.5 text-center font-medium">No</th>
                          <th className="px-3 py-2.5 text-left font-medium">Nama Barang/Jasa</th>
                          <th className="w-40 px-3 py-2.5 text-left font-medium">Barcode / Kode</th>
                          <th className="w-24 px-3 py-2.5 text-center font-medium">Qty</th>
                          <th className="w-40 px-3 py-2.5 text-right font-medium">Harga Satuan</th>
                          <th className="w-36 px-3 py-2.5 text-right font-medium">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {formData.services.map((service, index) => {
                          const isGroupHeader = isPackageHeaderService(service);
                          const isGroupMember = isPackageMemberService(service);
                          if (isGroupMember) return null;
                          const packageMembers = isGroupHeader
                            ? formData.services.slice(index + 1).filter((candidate, memberIndex, following) => (
                                isPackageMemberService(candidate)
                                && following.slice(0, memberIndex).every(isPackageMemberService)
                              ))
                            : [];
                          const visibleIndex = formData.services.slice(0, index).filter(candidate => !isPackageMemberService(candidate)).length + 1;
                          return (
                            <tr
                              key={service.id}
                              onClick={() => openServiceEditor(service)}
                              title="Klik untuk membuka rincian barang atau jasa"
                              className={`cursor-pointer ${selectedServiceId === service.id ? 'bg-blue-100 outline outline-1 outline-blue-400' : isGroupHeader ? 'bg-purple-50' : 'hover:bg-blue-50/40'}`}
                            >
                              <td className="px-3 py-2 text-center text-xs text-gray-400">{visibleIndex}</td>
                              <td className="px-3 py-2">
                                <div className="flex items-start gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <p className={`font-semibold ${isGroupHeader ? 'text-purple-700' : 'text-gray-900'}`}>{serviceReceiptName(service)}</p>
                                      {isGroupHeader && <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-medium text-purple-700">Harga Paket</span>}
                                    </div>
                                    <p className="font-mono text-[10px] text-gray-400">{serviceItemCode(service)}</p>
                                    {packageMembers.length > 0 && (
                                      <div className="mt-1.5 border-l-2 border-purple-200 pl-2 text-[11px] text-slate-600">
                                        <span className="mr-2 font-semibold text-purple-600">Isi paket:</span>
                                        <span className="inline-flex flex-wrap gap-x-3 gap-y-0.5">
                                          {packageMembers.map(member => <span key={member.id} className="inline-flex min-w-0 items-center gap-1"><span className="font-mono text-[9px] text-purple-500">{serviceItemCode(member)}</span><span>· {serviceReceiptName(member)} ×{member.qty}</span></span>)}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-2 font-mono text-xs text-gray-600">{serviceBarcodeOrCode(service)}</td>
                              <td className="px-3 py-2 text-center font-medium tabular-nums">{service.qty}</td>
                              <td className={`px-3 py-2 text-right tabular-nums ${isGroupHeader ? 'font-bold text-purple-700' : service.price === 0 ? 'text-amber-700' : 'text-gray-800'}`}>
                                Rp {service.price.toLocaleString('id-ID')}
                              </td>
                              <td className={`px-3 py-2 text-right font-bold whitespace-nowrap ${isGroupHeader ? 'text-purple-700' : 'text-gray-900'}`}>
                                Rp {(service.price * service.qty).toLocaleString('id-ID')}
                              </td>
                            </tr>
                          );
                        })}
                        {formData.services.filter(service => !isPackageMemberService(service)).length === 0 && (
                          <tr>
                            <td colSpan={6} className="h-48 px-4 text-center text-sm text-gray-400">
                              Belum ada layanan atau barang.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </>

                <div className="mt-2 flex flex-col gap-3 lg:flex-row lg:items-stretch">
                <div className="flex min-w-0 flex-1 flex-col rounded border border-gray-200 bg-gray-50 p-3">
                  <label htmlFor="wo-quotation-note" className="mb-1 text-sm font-medium text-gray-700">Keterangan WO / Penawaran</label>
                  <textarea id="wo-quotation-note" rows={3} maxLength={2000} value={formData.quotationNote || ''} disabled={serviceEditorReadOnly} onChange={event => setFormData(current => ({ ...current, quotationNote: event.target.value }))} placeholder="Tampil di cetakan Order Kerja / Penawaran" className="min-h-[72px] w-full flex-1 resize-y rounded border border-gray-300 bg-white px-3 py-2 text-sm disabled:bg-gray-100" />
                </div>
                <div className="flex w-full flex-col lg:w-[700px] lg:shrink-0">
                <BillingTreatmentSelect id="wo-billing-treatment" value={formData.billingTreatment} disabled={serviceEditorReadOnly || Boolean(editingWO?.invoiceId)} onChange={billingTreatment => setFormData(current => ({ ...current, billingTreatment, services: billingTreatment === 'goodwill' ? current.services.map(service => ({ ...service, price: 0 })) : current.services }))} />
                <div data-wo-total-summary className="ml-auto mt-2 hidden w-full max-w-[700px] grid-cols-3 divide-x divide-gray-300 border border-gray-400 bg-white shadow-[0_2px_7px_rgba(15,23,42,0.2)] sm:grid">
                  <div className="flex min-h-[72px] flex-col justify-between px-4 py-2.5">
                    <span className="text-sm font-medium text-gray-900">Sub Total</span>
                    <strong className="text-right text-base font-bold tabular-nums text-gray-950">Rp {totalServices.toLocaleString('id-ID')}</strong>
                  </div>
                  <div className="flex min-h-[72px] flex-col justify-between px-4 py-2.5">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-gray-900">
                      <span>Diskon</span>
                      <span className="rounded border border-blue-500 bg-blue-50 px-1 text-[11px] leading-4 text-blue-700">0%</span>
                    </div>
                    <div className="flex h-8 items-center border border-gray-400 bg-gray-50 px-2 text-sm text-gray-500">
                      <span>Rp</span>
                      <strong className="ml-auto font-semibold tabular-nums text-gray-700">0</strong>
                    </div>
                  </div>
                  <div className="flex min-h-[72px] flex-col justify-between px-4 py-2.5">
                    <span className="text-sm font-medium text-gray-900">Total</span>
                    <strong className="text-right text-base font-bold tabular-nums text-gray-950">Rp {totalServices.toLocaleString('id-ID')}</strong>
                  </div>
                </div>
                </div>
                </div>
              </div>

              {/* Pengukuran dan total; teknisi serta hasil kerja berada di tab Info lainnya. */}
              {editingWO && diagnosisMode && <div className="grid items-stretch justify-end gap-3 lg:grid-cols-[minmax(210px,1fr)]">
                <div className="grid min-h-[148px] grid-rows-2 gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[11px] font-semibold text-slate-600">LP (PSI)<input type="number" step="0.1" min="0" value={formData.diagnosisLp ?? ''} onChange={(event) => setFormData(prev => ({ ...prev, diagnosisLp: event.target.value === '' ? undefined : Number(event.target.value) }))} placeholder="35" className="mt-1 h-9 w-full rounded-lg border border-blue-200 bg-white px-2 text-sm font-normal outline-none focus:border-blue-500" /></label>
                    <label className="text-[11px] font-semibold text-slate-600">HP (PSI)<input type="number" step="0.1" min="0" value={formData.diagnosisHp ?? ''} onChange={(event) => setFormData(prev => ({ ...prev, diagnosisHp: event.target.value === '' ? undefined : Number(event.target.value) }))} placeholder="180" className="mt-1 h-9 w-full rounded-lg border border-blue-200 bg-white px-2 text-sm font-normal outline-none focus:border-blue-500" /></label>
                  </div>
                  <label className="text-[11px] font-semibold text-slate-600">Suhu (°C)<input type="number" step="0.1" value={formData.diagnosisTemperature ?? ''} onChange={(event) => setFormData(prev => ({ ...prev, diagnosisTemperature: event.target.value === '' ? undefined : Number(event.target.value) }))} placeholder="8" className="mt-1 h-9 w-full rounded-lg border border-blue-200 bg-white px-2 text-sm font-normal outline-none focus:border-blue-500" /></label>
                </div>
              </div>}
              </div>}

              {documentTab === 'info' && (
                <div data-wo-info-panel className="grid items-start gap-3 p-3 text-sm lg:grid-cols-[minmax(0,1.2fr)_minmax(360px,.8fr)] lg:p-4">
                  <header className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 lg:col-span-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Work Order</p>
                      <p className="truncate font-mono text-sm font-bold text-slate-900">{editingWO?.woNumber || 'Nomor dibuat saat Register'}</p>
                    </div>
                    <div className="hidden h-8 w-px bg-slate-200 sm:block" />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Cabang</p>
                      <p className="truncate font-semibold text-slate-700">{data.branches.find(branch => branch.id === infoBranchId)?.name || '-'}</p>
                    </div>
                    <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[10px] font-bold uppercase text-blue-700">{editingWO ? (workOrderDocumentStatus(editingWO)) : 'Draft'}</span>
                    <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-600">{(formData.technicianId ? 1 : 0) + formData.assistantTechnicianIds.length} teknisi</span>
                    {infoPanelLocked && <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-700"><LockKeyhole className="h-3 w-3" />{infoPanelInvoiceLocked ? 'Terkunci setelah faktur' : 'Mode lihat'}</span>}
                  </header>

                  <div className="grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-50 p-1 lg:hidden">
                    <button type="button" onClick={() => setInfoMobilePane('notes')} aria-pressed={infoMobilePane === 'notes'} className={`h-11 rounded-md text-xs font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 ${infoMobilePane === 'notes' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500'}`}>Catatan</button>
                    <button type="button" onClick={() => setInfoMobilePane('timeline')} aria-pressed={infoMobilePane === 'timeline'} className={`h-11 rounded-md text-xs font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 ${infoMobilePane === 'timeline' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500'}`}>Riwayat</button>
                  </div>

                  <div className={`min-w-0 space-y-2 ${infoMobilePane === 'timeline' ? 'hidden lg:block' : ''}`}>
                    <section data-wo-technician-panel className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="order-1 block min-w-0">
                          <span className="mb-1 block font-semibold text-slate-700">Teknisi <span className="text-red-500">*</span></span>
                          <select disabled={infoPanelLocked} value={formData.technicianId} onChange={(event) => {
                            const technician = eligibleTechnicians.find(user => user.id === event.target.value);
                            setFormData(previous => {
                              const nextAssistantIds = previous.assistantTechnicianIds.filter(id => id !== event.target.value);
                              return {
                                ...previous,
                                technicianId: event.target.value,
                                technicianName: technician?.name || '',
                                assistantTechnicianIds: nextAssistantIds,
                                assistantTechnicianNames: nextAssistantIds.map(id => eligibleTechnicians.find(user => user.id === id)?.name || previous.assistantTechnicianNames[previous.assistantTechnicianIds.indexOf(id)] || id),
                              };
                            });
                          }} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 sm:h-10">
                            <option value="">Pilih teknisi</option>
                            {formData.technicianId && !eligibleTechnicians.some(user => user.id === formData.technicianId) && <option value={formData.technicianId}>{formData.technicianName || formData.technicianId} · Penugasan lama</option>}
                            {eligibleTechnicians.map(user => <option key={user.id} value={user.id}>{user.name} · {user.roleName}</option>)}
                          </select>
                        </label>
                        <div className="order-2 min-w-0">
                          <span className="mb-1 block font-semibold text-slate-700">Teknisi 2</span>
                          <div className="min-w-0">
                            <details data-wo-action-menu onToggle={handleActionMenuToggle} onBlur={handleActionMenuBlur} onKeyDown={handleActionMenuKeyDown} className={`relative ${infoPanelLocked ? 'pointer-events-none' : ''}`}>
                              <summary aria-disabled={infoPanelLocked} tabIndex={infoPanelLocked ? -1 : 0} className={`flex h-11 cursor-pointer list-none items-center justify-between rounded-lg border border-slate-300 bg-white px-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:h-10 ${infoPanelLocked ? 'cursor-not-allowed bg-slate-100 text-slate-500' : ''}`}>
                                <span className={`truncate ${assignedAssistantTechnicians.length ? 'text-slate-800' : 'text-slate-400'}`}>{assignedAssistantTechnicians.length === 0 ? 'Pilih teknisi kedua' : assignedAssistantTechnicians.length === 1 ? assignedAssistantTechnicians[0].name : `${assignedAssistantTechnicians.length} teknisi dipilih`}</span>
                                <span className="ml-2 text-xs text-slate-500">▼</span>
                              </summary>
                              <div className="absolute left-0 right-0 z-40 mt-1 max-h-52 overflow-y-auto rounded-lg border border-slate-300 bg-white py-1 shadow-xl">
                                {eligibleTechnicians.filter(user => user.id !== formData.technicianId).map(user => {
                                  const checked = formData.assistantTechnicianIds.includes(user.id);
                                  return <label key={user.id} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-blue-50">
                                    <input type="checkbox" checked={checked} onChange={() => setFormData(previous => {
                                      const nextIds = checked ? previous.assistantTechnicianIds.filter(id => id !== user.id) : [...previous.assistantTechnicianIds, user.id];
                                      return { ...previous, assistantTechnicianIds: nextIds, assistantTechnicianNames: nextIds.map(id => eligibleTechnicians.find(candidate => candidate.id === id)?.name || previous.assistantTechnicianNames[previous.assistantTechnicianIds.indexOf(id)] || id) };
                                    })} />
                                    <span className="truncate">{user.name}</span>
                                  </label>;
                                })}
                                {eligibleTechnicians.filter(user => user.id !== formData.technicianId).length === 0 && <p className="px-3 py-2 text-xs text-slate-400">Tidak ada teknisi kedua lain di cabang ini.</p>}
                              </div>
                            </details>
                            {assignedAssistantTechnicians.length > 1 && <div className="mt-2 flex flex-wrap gap-1.5">{assignedAssistantTechnicians.map(technician => <span key={technician.id} className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700"><span className="truncate">{technician.name}</span>{!infoPanelLocked && <button type="button" onClick={() => setFormData(previous => {
                              const nextIds = previous.assistantTechnicianIds.filter(id => id !== technician.id);
                              return { ...previous, assistantTechnicianIds: nextIds, assistantTechnicianNames: nextIds.map(id => eligibleTechnicians.find(user => user.id === id)?.name || previous.assistantTechnicianNames[previous.assistantTechnicianIds.indexOf(id)] || id) };
                            })} className="grid h-4 w-4 flex-none place-items-center rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={`Hapus ${technician.name}`}><X className="h-3 w-3" /></button>}</span>)}</div>}
                          </div>
                        </div>
                      </div>
                    </section>

                    <section data-wo-work-notes className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                      <div className="space-y-2">
                        <div className="rounded-lg border border-cyan-100 bg-cyan-50/40 p-2" data-wo-measurements>
                          <div className="grid items-stretch gap-2 sm:grid-cols-[minmax(0,1fr)_240px]">
                            <div className="space-y-2">
                            {([
                              { label: 'Sebelum', values: { lp: formData.diagnosisLp, hp: formData.diagnosisHp, temperature: formData.diagnosisTemperature }, keys: { lp: 'diagnosisLp', hp: 'diagnosisHp', temperature: 'diagnosisTemperature' } },
                              { label: 'Setelah', values: { lp: formData.finalLp, hp: formData.finalHp, temperature: formData.finalTemperature }, keys: { lp: 'finalLp', hp: 'finalHp', temperature: 'finalTemperature' } },
                            ] as const).map(group => <div key={group.label} className="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2 rounded-lg border border-cyan-100 bg-white p-2"><span className="px-1 text-xs font-semibold text-slate-700">{group.label}</span><div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                              {([{ key: 'lp', label: 'LP (PSI)' }, { key: 'hp', label: 'HP (PSI)' }, { key: 'temperature', label: 'Suhu (°C)' }] as const).map(field => <label key={field.key} className="flex min-w-0 items-center gap-1.5 text-[10px] font-medium text-slate-500"><span className="whitespace-nowrap">{field.label}</span><input type="number" step="0.1" inputMode="decimal" disabled={infoPanelLocked} value={group.values[field.key] ?? ''} onChange={event => setFormData(previous => ({ ...previous, [group.keys[field.key]]: event.target.value === '' ? undefined : Number(event.target.value) }))} placeholder="—" className={`h-9 min-w-0 flex-none rounded-md border border-slate-300 px-2 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100 ${field.key === 'hp' ? 'w-16 sm:w-20' : 'w-14 sm:w-16'}`} /></label>)}
                            </div></div>)}
                            </div>
                            <div className="flex min-h-12 items-center rounded-lg border border-slate-200 bg-white p-2.5">
                              <label className="w-full text-xs font-semibold text-slate-700">Estimasi Lama Pekerjaan <span className="text-red-500">*</span><span className="mt-1 flex items-center gap-2"><input type="number" min={0.25} max={24} step={0.25} disabled={infoPanelLocked || formData.status === 'Proses'} value={formData.estimatedDurationMinutes === undefined ? '' : formData.estimatedDurationMinutes / 60} onChange={event => setFormData(previous => ({ ...previous, estimatedDurationMinutes: event.target.value === '' ? undefined : Math.round(Number(event.target.value) * 60) }))} placeholder="2" className="h-9 min-w-0 w-32 rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500" /><span className="font-medium text-slate-500">Jam</span></span></label>
                            </div>
                          </div>
                        </div>
                        <div className="space-y-2" data-wo-progress-notes>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {!infoPanelLocked && <button type="button" onClick={() => { setWorkNoteError(''); setWorkNoteModalOpen(true); }} className="inline-flex h-8 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"><Plus className="h-3.5 w-3.5" />Catatan</button>}
                            <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-medium text-slate-600">{workNoteEntries.length} catatan</span>
                          </div>
                          <div className="overflow-x-auto rounded-lg border border-slate-200">
                            <table className="w-full min-w-[420px] text-left text-xs">
                              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr><th className="w-36 px-3 py-2 font-semibold">Waktu · Teknisi</th><th className="px-3 py-2 font-semibold">Analisa / Catatan</th></tr></thead>
                              <tbody className="divide-y divide-slate-100">
                                {workNoteEntries.map(entry => <tr key={entry.id} className="align-top"><td className="px-3 py-2 text-slate-500"><span className="block font-medium text-slate-700">{entry.author}</span>{formatAuditTime(entry.at)}</td><td className="whitespace-pre-wrap px-3 py-2 leading-5 text-slate-700">{entry.text}</td></tr>)}
                                {!workNoteEntries.length && <tr><td colSpan={2} className="px-3 py-5 text-center text-slate-400">Belum ada catatan teknisi.</td></tr>}
                              </tbody>
                            </table>
                          </div>
                          {workNoteError && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-700">{workNoteError}</p>}
                          {workNoteModalOpen && <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/40 p-4" onMouseDown={event => { if (event.target === event.currentTarget && !isAddingWorkNote) setWorkNoteModalOpen(false); }}><section role="dialog" aria-modal="true" aria-labelledby="wo-note-modal-title" className="w-full max-w-lg rounded-xl bg-white p-4 shadow-2xl sm:p-5"><div className="mb-3 flex items-center justify-between"><h3 id="wo-note-modal-title" className="text-base font-bold text-slate-900">Tambah Catatan</h3><button type="button" onClick={() => setWorkNoteModalOpen(false)} disabled={isAddingWorkNote} className="grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-50" aria-label="Tutup"><X className="h-4 w-4" /></button></div><label className="block text-xs font-semibold text-slate-700">Analisa / Catatan<textarea autoFocus value={workNoteDraft} onChange={event => setWorkNoteDraft(event.target.value)} rows={5} maxLength={5000} placeholder="Tulis hasil pemeriksaan atau perkembangan pekerjaan..." className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" /></label><div className="mt-1 text-right text-[10px] text-slate-400">{workNoteDraft.length}/5000</div>{workNoteError && <p role="alert" className="mt-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-700">{workNoteError}</p>}<div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => { setWorkNoteModalOpen(false); setWorkNoteError(''); }} disabled={isAddingWorkNote} className="h-9 rounded-md border border-slate-300 px-3 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50">Batal</button><button type="button" onClick={() => void addWorkNote()} disabled={!workNoteDraft.trim() || isAddingWorkNote} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-700 px-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300">{isAddingWorkNote ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{isAddingWorkNote ? 'Menyimpan...' : 'Tambah'}</button></div></section></div>}
                        </div>
                      </div>
                    </section>
                  </div>

                  <section data-wo-audit-panel className={`min-h-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4 lg:sticky lg:top-2 ${infoMobilePane === 'notes' ? 'hidden lg:block' : ''}`}>
                    <div className="mb-3 flex items-center gap-2 border-b border-slate-200 pb-2.5">
                      <span className="grid h-8 w-8 flex-none place-items-center rounded-lg bg-blue-50 text-blue-700"><Clock3 className="h-4 w-4" /></span>
                      <div><h4 className="font-bold text-slate-900">Timeline WO</h4><p className="text-xs text-slate-500">Riwayat status, operasional, faktur, dan pembayaran.</p></div>
                      {financialTimelineLoading && <span className="ml-auto text-xs text-slate-400">Memuat…</span>}
                    </div>
                    {!editingWO ? <div className="flex min-h-[220px] items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-8 text-center text-sm text-slate-500">Timeline tersedia setelah WO diregister.</div> : (() => {
                      const timelineEvents = workOrderAuditTimeline(editingWO);
                      const latestEvent = timelineEvents[timelineEvents.length - 1];
                      return <>
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500"><strong className="text-slate-700">{timelineEvents.length} aktivitas</strong><span>Terakhir {latestEvent ? formatAuditTime(latestEvent.at) : '-'}</span></div>
                        <div className="max-h-[560px] space-y-2 overflow-y-auto pr-1">
                          {timelineEvents.map((event, index) => <div key={`${event.at}-${event.title}-${index}`} className="relative pl-6">
                            {index < timelineEvents.length - 1 && <span className="absolute bottom-[-10px] left-[5px] top-4 w-px bg-slate-200" />}
                            <span className={`absolute left-0 top-3 h-2.5 w-2.5 rounded-full ring-4 ring-white ${event.tone}`} />
                            <article className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 hover:border-slate-300">
                              <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-start gap-1.5">{event.linkedWoId && <GitBranch className="mt-0.5 h-3.5 w-3.5 flex-none text-violet-600" />}<p className="font-bold text-slate-900">{renderWorkOrderEventTitle(event)}</p></div><time className="flex-none whitespace-nowrap text-[10px] text-slate-400">{formatAuditTime(event.at)}</time></div>
                              <p className="mt-0.5 text-xs leading-5 text-slate-600">{event.description}</p>
                            </article>
                          </div>)}
                        </div>
                      </>;
                    })()}
                  </section>
                </div>
              )}

              {documentTab === 'estimate' && (
                <div className="p-4">
                  <h4 className="mb-3 border-b border-gray-300 pb-2 text-base font-medium text-blue-600">Biaya / Estimasi</h4>
                  <div className="overflow-hidden border border-gray-300">
                    {formData.services.filter(service => !isPackageMemberService(service)).map(service => (
                      <div key={service.id} className="grid grid-cols-[minmax(0,1fr)_80px_150px] border-b border-gray-200 px-3 py-2 text-sm last:border-b-0">
                        <span>{serviceReceiptName(service)}</span><span className="text-center">{service.qty}</span><strong className="text-right">Rp {(service.price * service.qty).toLocaleString('id-ID')}</strong>
                      </div>
                    ))}
                    {formData.services.filter(service => !isPackageMemberService(service)).length === 0 && <p className="px-4 py-12 text-center text-sm text-gray-400">Belum ada layanan atau barang.</p>}
                  </div>
                  <div className="ml-auto mt-3 flex max-w-sm items-center justify-between border border-gray-300 bg-gray-50 px-4 py-3"><span>Total Estimasi</span><strong className="text-lg text-blue-700">Rp {totalServices.toLocaleString('id-ID')}</strong></div>
                </div>
              )}

              {documentTab === 'payment' && (
                <div data-wo-payment-pane className="p-4">
                  {financialTimelineLoading ? <div className="border border-gray-300 bg-gray-50 px-4 py-12 text-center text-sm text-gray-500">Memuat faktur dan pembayaran…</div> : (() => {
                    const invoice = financialTimeline.woId === editingWO?.id ? financialTimeline.invoice : null;
                    if (!invoice) return <div className="border border-dashed border-gray-300 bg-gray-50 px-4 py-10 text-center text-sm text-gray-500"><p>WO ini belum memiliki faktur penjualan.</p>{editingWO?.status === 'Selesai' && hasPermission('invoice:create') && canEditWorkOrderInActiveBranch(editingWO) && <button type="button" onClick={() => handleOpenInvoiceFromEditor(editingWO)} className="mt-3 border border-emerald-700 bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">Buat Faktur</button>}</div>;
                    const remaining = Math.max(0, invoice.total - invoice.payment);
                    const isPaid = remaining === 0 && invoice.payment > 0;
                    const invoiceRows = [
                      ['No. Faktur', invoice.invoiceNumber, 'text-blue-700'],
                      ['Total', `Rp ${invoice.total.toLocaleString('id-ID')}`, ''],
                      ['Uang Muka', 'Rp 0', ''],
                      ['Pembayaran', `Rp ${invoice.payment.toLocaleString('id-ID')}`, ''],
                      ['Retur', 'Rp 0', ''],
                      ['Piutang', `Rp ${remaining.toLocaleString('id-ID')}`, remaining > 0 ? 'text-orange-700' : 'text-emerald-700'],
                    ];
                    return <div className="grid min-h-[360px] gap-5 border border-gray-300 bg-white p-3 lg:grid-cols-2">
                      <section className="min-w-0">
                        <h4 className="mb-2 border-b border-gray-300 pb-2 text-lg font-medium text-blue-600">Informasi Faktur</h4>
                        <div data-wo-payment-summary className="grid overflow-hidden border border-gray-300 bg-white text-sm">
                          {invoiceRows.map(([label, value, color]) => <div key={label} className="flex items-center justify-between gap-4 border-b border-gray-300 px-3 py-2 last:border-b-0"><span>{label}</span><strong className={`text-right ${color}`}>{value}</strong></div>)}
                          <div className="flex items-center justify-between gap-4 border-t border-gray-300 px-3 py-2"><span>Status</span><strong className={`border px-3 py-0.5 ${isPaid ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-orange-300 bg-orange-50 text-orange-700'}`}>{invoiceStatusLabel(invoice)}</strong></div>
                          <div data-wo-payment-last-row className="flex items-center justify-between gap-4 border-t border-gray-300 px-3 py-2"><span>Tanggal Faktur</span><strong>{formatBusinessDate(invoice.date)}</strong></div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {hasPermission('invoice:view') && <button type="button" onClick={() => window.location.assign(`/invoices?view=${encodeURIComponent(invoice.id)}`)} className="border border-blue-600 px-3 py-1.5 font-medium text-blue-700 hover:bg-blue-50">Lihat Faktur</button>}
                          {financialTimeline.canViewPayments && hasPermission('payment:view') && <button type="button" onClick={() => openCustomerPayments(invoice.id)} className="border border-blue-600 px-3 py-1.5 font-medium text-blue-700 hover:bg-blue-50">Buka Daftar Pembayaran</button>}
                          {remaining > 0 && hasPermission('payment:create') && <button type="button" onClick={() => openCustomerPayments(invoice.id, true)} className="border border-emerald-700 bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700">+ Pembayaran</button>}
                        </div>
                      </section>
                      <section className="relative min-w-0 overflow-hidden">
                        <h4 className="mb-2 border-b border-gray-300 pb-2 text-lg font-medium text-blue-600">Riwayat Pembayaran</h4>
                        {financialTimeline.canViewPayments ? <div data-wo-payment-history className="relative z-10 max-h-64 space-y-2 overflow-y-auto overscroll-contain pr-1">{financialTimeline.payments.map(payment => <div key={payment.id} className="border border-gray-300 bg-white px-3 py-2 text-sm"><div className="flex items-start justify-between gap-4"><strong className="text-blue-700">{payment.paymentNumber}</strong><strong>Rp {payment.amount.toLocaleString('id-ID')}</strong></div><div className="mt-1 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-gray-500"><span>{formatBusinessDate(payment.date)} · {payment.paymentMethod}{payment.accountName ? ` · ${payment.accountName}` : ''}</span><span>{payment.createdByName || '-'}</span></div></div>)}{financialTimeline.payments.length === 0 && <div className="border border-dashed border-gray-300 px-4 py-8 text-center text-sm text-gray-400">Belum ada pembayaran untuk faktur ini.</div>}</div> : <div className="border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">Anda tidak memiliki hak akses untuk melihat rincian pembayaran.</div>}
                        {isPaid && <div aria-label="Faktur lunas" className="pointer-events-none absolute left-1/2 top-[58%] z-0 -translate-x-1/2 -translate-y-1/2 -rotate-12 rounded-full border-[6px] border-emerald-300/50 px-7 py-5 text-4xl font-black tracking-wider text-emerald-400/50">LUNAS</div>}
                      </section>
                    </div>;
                  })()}
                </div>
              )}
              </div>
            </form>

              {/* Aksi mobile berada di luar area scroll agar tidak menutupi isi form. */}
              <div data-wo-mobile-footer className="relative z-40 flex flex-shrink-0 items-center gap-2 border-t border-gray-200 bg-white px-3 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.6rem)] shadow-[0_-8px_20px_rgba(15,23,42,0.08)] sm:px-6 lg:hidden">
                <div data-wo-mobile-summary className="mr-auto min-w-0 leading-tight">
                  <span className="block text-[10px] font-medium text-gray-500">{formData.services.filter(service => !isPackageMemberService(service)).length} item</span>
                  <strong className="block truncate text-sm font-bold tabular-nums text-blue-700">Rp {totalServices.toLocaleString('id-ID')}</strong>
                </div>
                <button
                  type="button"
                  onClick={() => { void requestCloseEditor(); }}
                  className="h-10 rounded-lg border border-gray-300 px-3 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 sm:px-5 sm:text-sm"
                >
                  {editingWO ? 'Tutup' : 'Batal'}
                </button>
                {editingWO && !workOrderViewOnly && canEditWorkOrderInActiveBranch(editingWO) && !editingWO.invoiceId && (editingWO.status === 'Register' || editingWO.status === 'Proses' || editingWO.status === 'Selesai' || (editingWO.status === 'Closed' && !editingWO.continuedToWoId && hasPermission('wo:create')) || diagnosisMode) && (
                  <div className="relative">
                    <button
                      data-wo-mobile-process
                      type="button"
                      aria-expanded={mobileProcessMenuOpen}
                      onClick={() => setMobileProcessMenuOpen(open => !open)}
                      className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border border-blue-600 bg-white px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 sm:px-5 sm:text-sm"
                    >
                      Proses <span aria-hidden="true">⌃</span>
                    </button>
                    {mobileProcessMenuOpen && (
                      <>
                        <button type="button" aria-label="Tutup menu proses" onClick={() => setMobileProcessMenuOpen(false)} className="fixed inset-0 z-40 cursor-default" />
                        <div className="absolute bottom-full right-0 z-50 mb-2 w-60 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 text-sm shadow-2xl">
                          {editingWO.status === 'Register' && <>
                            {formData.services.length > 0 && validBillingTotal(totalServices, formData.billingTreatment) ? (
                              <button type="button" onClick={() => { setMobileProcessMenuOpen(false); requestStartProcessing(editingWO, true); }} className="block w-full px-3 py-2.5 text-left text-gray-700 hover:bg-blue-50 hover:text-blue-700">Dikerjakan</button>
                            ) : (
                              <button type="button" disabled title="Tambahkan layanan dengan estimasi lebih dari Rp0" className="block w-full cursor-not-allowed px-3 py-2.5 text-left text-gray-300">Dikerjakan</button>
                            )}
                            <button type="button" onClick={() => { setMobileProcessMenuOpen(false); requestStatusChange(editingWO, 'Closed'); }} className="block w-full px-3 py-2.5 text-left font-medium text-rose-600 hover:bg-rose-50">Batalkan / Lost Sales</button>
                          </>}
                          {editingWO.status === 'Proses' && <>
                            <button type="button" onClick={() => { setMobileProcessMenuOpen(false); openCompletionModal(editingWO); }} className="block w-full px-3 py-2.5 text-left text-emerald-700 hover:bg-emerald-50">Tandai Selesai</button>
                            <button type="button" onClick={() => { setMobileProcessMenuOpen(false); requestStatusChange(editingWO, 'Closed'); }} className="block w-full px-3 py-2.5 text-left font-medium text-rose-600 hover:bg-rose-50">Batalkan Pekerjaan / Lost Sales</button>
                          </>}
                          {editingWO.status === 'Selesai' && <>
                            {hasPermission('invoice:create') && <button type="button" onClick={() => { setMobileProcessMenuOpen(false); handleOpenInvoiceFromEditor(editingWO); }} className="block w-full px-3 py-2.5 text-left text-emerald-700 hover:bg-emerald-50">Buat Faktur</button>}
                            <button type="button" onClick={() => { setMobileProcessMenuOpen(false); handleReopenCompletedWorkOrder(editingWO); }} className="block w-full px-3 py-2.5 text-left text-blue-700 hover:bg-blue-50">Kembali ke Dikerjakan</button>
                            <button type="button" onClick={() => { setMobileProcessMenuOpen(false); requestStatusChange(editingWO, 'Closed'); }} className="block w-full px-3 py-2.5 text-left font-medium text-rose-600 hover:bg-rose-50">Batalkan / Lost Sales</button>
                          </>}
                          {editingWO.status === 'Closed' && !editingWO.continuedToWoId && hasPermission('wo:create') && <button type="button" onClick={() => { setMobileProcessMenuOpen(false); setLostSalesFollowUp(editingWO); }} className="block w-full px-3 py-2.5 text-left font-medium text-blue-700 hover:bg-blue-50">Tindak Lanjut Lost Sales</button>}
                          {diagnosisMode && hasPermission('invoice:create') && <button type="button" onClick={() => { setMobileProcessMenuOpen(false); diagnosisSubmitAction.current = 'invoice'; void handleSubmit(); }} className="block w-full border-t border-gray-100 px-3 py-2.5 text-left font-semibold text-green-700 hover:bg-green-50">Selesai &amp; Tagihkan</button>}
                        </div>
                      </>
                    )}
                  </div>
                )}
                <button
                  data-wo-mobile-save
                  type="submit"
                  form="work-order-entry-form"
                  disabled={infoPanelLocked
                    || Boolean(editingWO && (Boolean(editingWO.invoiceId) || !editorHasUnsavedChanges))
                    || (!editingWO ? isAutoRegistering : false)}
                  onClick={() => {
                    diagnosisSubmitAction.current = 'save';
                  }}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white shadow-lg shadow-blue-600/20 transition-colors hover:bg-blue-700 disabled:bg-gray-300 sm:gap-2 sm:px-5 sm:text-sm"
                >
                  {editingWO ? <Save className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                  {diagnosisMode
                    ? 'Simpan Diagnosa & Tutup'
                    : editingWO
                      ? 'Simpan & Tutup'
                      : isAutoRegistering ? 'Meregister...' : 'Register'}
                </button>
              </div>
          </div>
        </div>
      )}

      {/* ===== Peringatan: WO aktif sudah ada untuk plat ini ===== */}
      {activeWoConflict && (() => {
        const conflict = activeWoConflict;
        const sameBranch = conflict.branchId === resolveBranchId();
        const conflictBranchName = data.branches.find(b => b.id === conflict.branchId)?.name || conflict.branchId;
        const conflictSummary = [
          `Mobil ${conflict.plateNumber} sudah memiliki WO aktif`,
          `Nomor WO: ${conflict.woNumber}`,
          `Cabang: ${conflictBranchName}`,
          `Tanggal: ${conflict.date}`,
          `Status: ${statusLabel(conflict.status)}`,
          `Total sementara: Rp ${conflict.total.toLocaleString('id-ID')}`,
        ].join('\n');
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="active-wo-conflict-title">
            <div className="w-full max-w-[520px] overflow-hidden rounded-md bg-white shadow-2xl">
              <header className="flex h-10 items-center justify-between bg-[#0b3265] px-3 text-white">
                <div className="flex min-w-0 items-center gap-2">
                  <AlertTriangle className="h-5 w-5 shrink-0 fill-white text-white" />
                  <h3 id="active-wo-conflict-title" className="truncate text-sm font-medium">Mobil sudah memiliki WO aktif</h3>
                </div>
                <button type="button" onClick={() => setActiveWoConflict(null)} className="grid h-8 w-8 shrink-0 place-items-center rounded hover:bg-white/10" aria-label="Tutup peringatan WO aktif"><X className="h-5 w-5" /></button>
              </header>

              <div className="px-3 pb-3 pt-4">
                <div className="grid gap-3 sm:grid-cols-[76px_minmax(0,1fr)] sm:items-start">
                  <div className="relative mx-auto h-16 w-[70px]">
                    <AlertTriangle className="h-16 w-[70px] fill-[#ff4d4f] stroke-[#0b3265] stroke-[1.5]" />
                    <X className="pointer-events-none absolute left-1/2 top-[25px] h-7 w-7 -translate-x-1/2 stroke-[4] text-white" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-base font-normal text-gray-900">
                      Kendaraan <strong className="font-medium">{conflict.plateNumber}</strong> masih memiliki WO aktif:
                    </p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm font-normal text-[#bd1230]">
                      <li><strong className="font-mono font-medium">{conflict.woNumber}</strong> · {conflictBranchName}</li>
                      <li>{conflict.date} · {statusLabel(conflict.status)} · Rp {conflict.total.toLocaleString('id-ID')}</li>
                    </ul>
                    <p className="mt-2 text-xs font-normal leading-5 text-gray-600">
                      Satu mobil hanya boleh memiliki satu WO aktif. Buka WO tersebut untuk melanjutkan pekerjaan
                      {sameBranch ? '.' : ', atau lanjutkan di cabang ini untuk membuat WO baru dan menandai WO lama selesai.'}
                    </p>
                  </div>
                </div>

                <footer className="mt-3 flex flex-col-reverse gap-2 border-t border-gray-200 pt-3 sm:flex-row sm:items-center sm:justify-between">
                  <button
                    type="button"
                    onClick={() => void navigator.clipboard.writeText(conflictSummary).catch(() => showAccurateNotice('Informasi WO gagal disalin.'))}
                    className="h-10 rounded-sm border border-blue-300 bg-white px-4 text-sm font-normal text-blue-700 hover:bg-blue-50"
                  >
                    Salin
                  </button>
                  <div className="flex flex-col-reverse gap-1.5 sm:flex-row sm:justify-end">
                    <button
                      type="button"
                      onClick={() => setActiveWoConflict(null)}
                      className="h-10 rounded-sm border border-gray-300 bg-white px-4 text-sm font-normal text-gray-700 hover:bg-gray-50"
                    >
                      Batal
                    </button>
                    {!sameBranch && (
                      <button
                        type="button"
                        onClick={() => { const target = conflict; setActiveWoConflict(null); setContinueWO(target); }}
                        className="h-10 rounded-sm bg-cyan-600 px-4 text-sm font-medium text-white hover:bg-cyan-700"
                      >
                        Lanjutkan di Cabang Ini
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void openActiveWorkOrder(conflict)}
                      className="h-10 rounded-sm bg-[#1f4fa3] px-4 text-sm font-medium text-white hover:bg-blue-800"
                    >
                      {activeWorkOrderActionLabel(conflict, sameBranch)}
                    </button>
                  </div>
                </footer>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ===== Form penyelesaian pekerjaan ===== */}
      {completionWO && (
        <div className="fixed inset-0 z-[75] flex items-stretch justify-center bg-black/55 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="completion-title">
          <div className="flex h-[100dvh] max-h-[100dvh] w-full max-w-3xl flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl">
            <div className="flex flex-shrink-0 items-start justify-between bg-gradient-to-r from-emerald-600 to-green-700 px-5 py-4 text-white">
              <div className="flex min-w-0 items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-6 w-6 flex-shrink-0" />
                <div className="min-w-0">
                  <h3 id="completion-title" className="text-lg font-bold">Penyelesaian Pekerjaan</h3>
                  <p className="truncate font-mono text-xs text-emerald-100">{completionWO.woNumber} · {completionWO.plateNumber}</p>
                </div>
              </div>
              <button type="button" disabled={isCompletingWO} onClick={closeCompletionModal} className="rounded-lg p-2 hover:bg-white/20 disabled:opacity-50" aria-label="Tutup"><X className="h-5 w-5" /></button>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-5 sm:p-6">
              <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm">
                <div className="flex justify-between gap-4"><span className="text-gray-500">Pelanggan</span><strong className="text-right text-gray-900">{completionWO.customerName}</strong></div>
                <div className="mt-1 flex justify-between gap-4"><span className="text-gray-500">Kendaraan</span><strong className="text-right text-gray-900">{completionWO.vehicleInfo}</strong></div>
                <div className="mt-1 flex justify-between gap-4"><span className="text-gray-500">Total pekerjaan</span><strong className="text-blue-700">Rp {completionWO.total.toLocaleString('id-ID')}</strong></div>
              </div>

              <BillingTreatmentSelect id="completion-billing-treatment" value={completionWO.billingTreatment} disabled={isCompletingWO} onChange={billingTreatment => { setCompletionWO(current => current ? { ...current, billingTreatment, services: billingTreatment === 'goodwill' ? current.services.map(service => ({ ...service, price: 0 })) : current.services, total: billingTreatment === 'goodwill' ? 0 : current.total } : current); setCompletionError(''); }} />
              {(completionWO.diagnosisTemperature !== undefined || completionWO.diagnosisLp !== undefined || completionWO.diagnosisHp !== undefined) && (
                <div className="rounded-xl border border-cyan-200 bg-cyan-50 p-3 text-sm text-cyan-900">
                  <p className="font-semibold">Pengukuran saat diagnosa</p>
                  <p className="mt-1">Suhu: {completionWO.diagnosisTemperature ?? '-'}°C · LP: {completionWO.diagnosisLp ?? '-'} psi · HP: {completionWO.diagnosisHp ?? '-'} psi</p>
                </div>
              )}

              <div>
                <div className="mb-2">
                  <h4 className="font-semibold text-gray-900">Pengukuran akhir</h4>
                  <p className="text-xs text-gray-500">Opsional, tetapi jika diisi ketiganya harus lengkap.</p>
                </div>
                <div className="grid grid-cols-3 gap-2 sm:gap-3">
                  <label className="text-xs font-semibold text-gray-700">Suhu (°C)
                    <input inputMode="decimal" value={completionForm.temperature} onChange={(e) => { setCompletionForm(current => ({ ...current, temperature: e.target.value })); setCompletionError(''); }} placeholder="8" className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-right text-base font-semibold outline-none focus:border-emerald-500" />
                  </label>
                  <label className="text-xs font-semibold text-gray-700">LP (psi)
                    <input inputMode="decimal" value={completionForm.lp} onChange={(e) => { setCompletionForm(current => ({ ...current, lp: e.target.value })); setCompletionError(''); }} placeholder="35" className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-right text-base font-semibold outline-none focus:border-emerald-500" />
                  </label>
                  <label className="text-xs font-semibold text-gray-700">HP (psi)
                    <input inputMode="decimal" value={completionForm.hp} onChange={(e) => { setCompletionForm(current => ({ ...current, hp: e.target.value })); setCompletionError(''); }} placeholder="180" className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-right text-base font-semibold outline-none focus:border-emerald-500" />
                  </label>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-sm font-semibold text-gray-800">Catatan hasil pekerjaan</label>
                <p className="mb-2 text-xs text-gray-500">Wajib bila pengukuran akhir tidak diisi lengkap.</p>
                <div className="mb-2 flex flex-wrap gap-2">
                  {COMPLETION_NOTE_TEMPLATES.map(template => (
                    <button key={template} type="button" onClick={() => { setCompletionForm(current => ({ ...current, note: template })); setCompletionError(''); }} className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-left text-xs font-medium text-emerald-800 hover:bg-emerald-100">
                      {template.replace(/\.$/, '')}
                    </button>
                  ))}
                </div>
                <textarea rows={4} value={completionForm.note} onChange={(e) => { setCompletionForm(current => ({ ...current, note: e.target.value })); setCompletionError(''); }} placeholder="Tuliskan hasil akhir, pengujian, atau keterangan pekerjaan..." className="w-full resize-y rounded-xl border border-gray-300 px-3 py-3 text-sm outline-none focus:border-emerald-500" />
              </div>

              {completionError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <span>{completionError}</span>
                </div>
              )}
            </div>

            <div className="flex flex-shrink-0 gap-3 border-t border-gray-200 bg-white p-4 sm:justify-end sm:px-6">
              <button type="button" disabled={isCompletingWO} onClick={closeCompletionModal} className="flex-1 rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 sm:flex-none">Batal</button>
              <button type="button" disabled={isCompletingWO} onClick={() => void completeWorkOrder()} className="inline-flex flex-[1.5] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60 sm:flex-none">
                <CheckCircle2 className="h-4 w-4" />{isCompletingWO ? 'Menyimpan...' : 'Simpan & Selesaikan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Edit Catatan WO ===== */}
      {workResultEditor && (
        <div className="fixed inset-0 z-[75] flex items-stretch justify-center bg-black/55 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="work-result-title">
          <div className="flex h-[100dvh] max-h-[100dvh] w-full max-w-lg flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl">
            <div className="flex flex-shrink-0 items-start justify-between bg-gradient-to-r from-cyan-600 to-blue-700 px-5 py-4 text-white">
              <div className="flex min-w-0 items-start gap-3">
                <Edit className="mt-0.5 h-6 w-6 flex-shrink-0" />
                <div className="min-w-0">
                  <h3 id="work-result-title" className="text-lg font-bold">Edit Catatan</h3>
                  <p className="truncate font-mono text-xs text-blue-100">{workResultEditor.woNumber} · {workResultEditor.plateNumber}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSavingWorkResult}
                onClick={closeWorkResultEditor}
                className="rounded-lg p-2 hover:bg-white/20 disabled:opacity-50"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-5 sm:grid-cols-2 sm:p-6">
              <label className="block text-sm font-semibold text-gray-900">
                Keluhan Pelanggan <span className="text-red-500">*</span>
                <textarea rows={7} value={workComplaintText} onChange={(event) => setWorkComplaintText(event.target.value)} placeholder="Tuliskan keluhan pelanggan..." className="mt-2 w-full resize-y rounded-xl border border-gray-300 px-3 py-3 text-sm font-normal outline-none focus:border-cyan-500" autoFocus />
              </label>
              <label className="block text-sm font-semibold text-gray-900">
                Keterangan Servis
                <textarea rows={7} value={workResultText} onChange={(event) => setWorkResultText(event.target.value)} placeholder="Tuliskan pekerjaan atau hasil servis..." className="mt-2 w-full resize-y rounded-xl border border-gray-300 px-3 py-3 text-sm font-normal outline-none focus:border-cyan-500" />
              </label>
            </div>
            <div className="flex flex-shrink-0 gap-3 border-t border-gray-200 bg-white p-4 sm:justify-end sm:px-6">
              <button
                type="button"
                disabled={isSavingWorkResult}
                onClick={closeWorkResultEditor}
                className="flex-1 rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 sm:flex-none"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSavingWorkResult}
                onClick={() => void saveWorkResult()}
                className="inline-flex flex-[1.5] items-center justify-center gap-2 rounded-lg bg-cyan-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-cyan-700 disabled:cursor-wait disabled:opacity-60 sm:flex-none"
              >
                <CheckCircle2 className="h-4 w-4" />
                {isSavingWorkResult ? 'Menyimpan...' : 'Simpan Catatan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Konfirmasi ubah status WO ===== */}
      {statusDialog && (() => {
        const { wo, next } = statusDialog;
        const needsReason = next === 'Closed';
        const closeStatusDialog = () => {
          setStatusDialog(null);
          setCancelStep(1);
          setCancelReasonChoice('');
          setCancelReasonNotes('');
        };
        const lostSalesReasons = (data.settings.lostSalesReasonTemplates || DEFAULT_LOST_SALES_REASONS).filter(reason => reason.isActive);
        const selectedLostSalesReason = lostSalesReasons.find(reason => reason.id === cancelReasonChoice);
        const finalCancelReason = selectedLostSalesReason?.requiresNote
          ? `${selectedLostSalesReason.label}: ${cancelReasonNotes.trim()}`
          : cancelReasonNotes.trim() ? `${selectedLostSalesReason?.label} — ${cancelReasonNotes.trim()}` : (selectedLostSalesReason?.label || '');
        const finalCancelEnabled = Boolean(selectedLostSalesReason
          && (!selectedLostSalesReason.requiresNote || cancelReasonNotes.trim()));
        return (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md rounded-xl bg-white shadow-2xl">
              <div className={`flex items-center justify-between rounded-t-xl bg-gradient-to-r px-6 py-4 text-white ${needsReason ? 'from-rose-600 to-red-700' : 'from-blue-600 to-indigo-600'}`}>
                <div className="flex items-center gap-2">
                  {needsReason ? <AlertTriangle className="h-5 w-5" /> : <ArrowLeftRight className="h-5 w-5" />}
                  <div><h3 className="text-lg font-bold">{needsReason ? 'Batalkan Pekerjaan' : 'Ubah status WO'}</h3>{needsReason && <p className="text-xs text-rose-100">Konfirmasi {cancelStep} dari 2</p>}</div>
                </div>
                <button onClick={closeStatusDialog} className="rounded-lg p-2 hover:bg-white/20"><X className="h-5 w-5" /></button>
              </div>
              <div className="space-y-4 p-6 text-sm">
                <p className="text-gray-700">
                  Ubah status <strong className="font-mono">{wo.woNumber}</strong> dari{' '}
                  <span className={`rounded px-2 py-0.5 text-xs font-semibold ${isTransferredWorkOrder(wo) ? 'bg-violet-100 text-violet-800' : statusColors[wo.status]}`}>{workOrderDocumentStatus(wo)}</span>
                  {' → '}
                  <span className={`rounded px-2 py-0.5 text-xs font-semibold ${statusColors[next]}`}>{statusLabel(next)}</span>?
                </p>
                <div className="rounded-lg bg-gray-50 p-3 text-xs text-gray-600 space-y-0.5">
                  <p>Pelanggan: <strong>{wo.customerName}</strong> ({wo.plateNumber})</p>
                  <p>Layanan: {wo.services.length} item</p>
                  <p>Total: Rp {wo.total.toLocaleString('id-ID')}</p>
                </div>
                {next === 'Proses' && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-gray-700">Estimasi Pekerjaan <span className="text-red-500">*</span></label>
                    <div className="flex items-center gap-2">
                      <input type="number" min={0.25} max={24} step={0.25} value={estimatedDurationInput} onChange={event => setEstimatedDurationInput(event.target.value)} className="h-10 min-w-0 flex-1 rounded-lg border border-gray-300 px-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                      <span className="text-xs text-gray-500">Jam</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">{[0.5, 1, 1.5, 2, 3, 4].map(hours => <button key={hours} type="button" onClick={() => setEstimatedDurationInput(String(hours))} className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${estimatedDurationInput === String(hours) ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>{hours.toLocaleString('id-ID')} jam</button>)}</div>
                    <p className="mt-1.5 text-[11px] text-gray-500">Target selesai dihitung server saat pekerjaan mulai. Jika terlewati, tabel WO menampilkan Dikerjakan Terlambat.</p>
                  </div>
                )}
                {needsReason && cancelStep === 1 && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-800">
                    <strong>Apakah betul pekerjaan ini mau dibatalkan?</strong>
                    <p className="mt-1 text-xs">WO akan menjadi Lost Sales. Data layanan tetap tersimpan dan pembatalan tercatat pada timeline.</p>
                  </div>
                )}
                {needsReason && cancelStep === 2 && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-gray-700">Alasan Lost Sales <span className="text-red-500">*</span></label>
                      <select value={cancelReasonChoice} onChange={(e) => setCancelReasonChoice(e.target.value)} className="w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-rose-500">
                        <option value="">Pilih alasan pembatalan</option>
                        {lostSalesReasons.map(reason => <option key={reason.id} value={reason.id}>{reason.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-gray-700">Catatan {selectedLostSalesReason?.requiresNote ? <span className="text-red-500">*</span> : '(opsional)'}</label>
                      <textarea value={cancelReasonNotes} onChange={(e) => setCancelReasonNotes(e.target.value)} rows={2} placeholder="Tambahkan rincian alasan" className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-rose-500" />
                    </div>
                  </>
                )}
                <div className="flex justify-end gap-2 border-t border-gray-200 pt-4">
                  {needsReason && cancelStep === 2
                    ? <button onClick={() => setCancelStep(1)} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">Kembali</button>
                    : <button onClick={closeStatusDialog} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">{needsReason ? 'Tidak' : 'Batal'}</button>}
                  {needsReason
                    ? cancelStep === 1
                      ? <button onClick={() => setCancelStep(2)} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700">Ya, Lanjutkan</button>
                      : <button onClick={() => void confirmStatusChange(finalCancelReason)} disabled={!finalCancelEnabled || isChangingStatus} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:bg-gray-300">{isChangingStatus ? 'Memproses...' : 'Batalkan &amp; Jadikan Lost Sales'}</button>
                    : <button onClick={() => void confirmStatusChange()} disabled={isChangingStatus || (next === 'Proses' && (!Number.isInteger(Number(estimatedDurationInput)) || Number(estimatedDurationInput) < 15 || Number(estimatedDurationInput) > 1440))} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300">{isChangingStatus ? 'Memproses...' : 'Ya, Ubah Status'}</button>}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {showPendingTemplateEditor && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-slate-800 px-5 py-4 text-white">
              <div>
                <h3 className="font-bold">Template Alasan Pending</h3>
                <p className="text-xs text-slate-300">Perubahan berlaku untuk transaksi berikutnya.</p>
              </div>
              <button type="button" onClick={() => setShowPendingTemplateEditor(false)} className="rounded-lg p-2 hover:bg-white/10"><X className="h-5 w-5" /></button>
            </div>
            <div className="max-h-[60vh] space-y-2 overflow-y-auto p-5">
              {pendingTemplateDraft.map((template, index) => (
                <div key={template.id} className={`flex items-center gap-2 rounded-lg border p-2 ${template.isActive ? 'bg-white' : 'bg-gray-100 opacity-70'}`}>
                  <div className="flex flex-col">
                    <button type="button" disabled={index === 0} onClick={() => movePendingTemplate(index, -1)} className="h-5 px-1 text-xs text-gray-500 disabled:opacity-20">▲</button>
                    <button type="button" disabled={index === pendingTemplateDraft.length - 1} onClick={() => movePendingTemplate(index, 1)} className="h-5 px-1 text-xs text-gray-500 disabled:opacity-20">▼</button>
                  </div>
                  <input value={template.label} onChange={(e) => setPendingTemplateDraft(current => current.map(item => item.id === template.id ? { ...item, label: e.target.value } : item))} className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500" />
                  <button type="button" onClick={() => setPendingTemplateDraft(current => current.map(item => item.id === template.id ? { ...item, isActive: !item.isActive } : item))} className={`rounded-lg px-2.5 py-2 text-xs font-semibold ${template.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-600'}`}>{template.isActive ? 'Aktif' : 'Nonaktif'}</button>
                  <button type="button" onClick={() => setPendingTemplateDraft(current => current.filter(item => item.id !== template.id))} className="rounded-lg p-2 text-red-600 hover:bg-red-50" title="Hapus"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
              <div className="flex gap-2 border-t pt-3">
                <input value={newPendingTemplate} onChange={(e) => setNewPendingTemplate(e.target.value)} onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const label = newPendingTemplate.trim();
                    if (label) {
                      setPendingTemplateDraft(current => [...current, { id: `reason-${Date.now()}`, label, isActive: true }]);
                      setNewPendingTemplate('');
                    }
                  }
                }} placeholder="Alasan baru..." className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm" />
                <button type="button" onClick={() => {
                  const label = newPendingTemplate.trim();
                  if (!label) return;
                  setPendingTemplateDraft(current => [...current, { id: `reason-${Date.now()}`, label, isActive: true }]);
                  setNewPendingTemplate('');
                }} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white"><Plus className="h-4 w-4" /></button>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t px-5 py-4">
              <button type="button" onClick={() => setShowPendingTemplateEditor(false)} className="rounded-lg border px-4 py-2 text-sm">Batal</button>
              <button type="button" disabled={savingPendingTemplates} onClick={savePendingTemplates} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><Save className="h-4 w-4" />{savingPendingTemplates ? 'Menyimpan...' : 'Simpan Template'}</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Lanjutkan Pengecekan di Cabang Ini ===== */}
      {continueWO && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between rounded-t-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-6 py-4 text-white">
              <div className="flex items-center gap-3">
                <ArrowLeftRight className="h-6 w-6" />
                <div>
                  <h3 className="text-lg font-bold">Lanjutkan Pengerjaan</h3>
                  <p className="text-sm text-cyan-100">Dari {continueWO.woNumber}</p>
                </div>
              </div>
              <button onClick={() => setContinueWO(null)} className="rounded-lg p-2 hover:bg-white/20"><X className="h-5 w-5" /></button>
            </div>

            <div className="space-y-4 p-6">
              <div className="rounded-lg bg-gray-50 p-3 text-sm">
                <div className="flex justify-between py-0.5"><span className="text-gray-500">Pelanggan</span><span className="font-medium">{continueWO.customerName}</span></div>
                <div className="flex justify-between py-0.5"><span className="text-gray-500">Kendaraan</span><span className="font-medium">{continueWO.plateNumber}</span></div>
                <div className="flex justify-between py-0.5"><span className="text-gray-500">Estimasi</span><span className="font-medium">Rp {continueWO.total.toLocaleString('id-ID')}</span></div>
                <div className="mt-2 flex items-center justify-between border-t border-gray-200 pt-2">
                  <span className="text-gray-500">Dicek di</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">
                    <Building2 className="h-3 w-3" />
                    {data.branches.find(b => b.id === continueWO.branchId)?.name}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-gray-500">Dikerjakan di</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-cyan-100 px-2 py-0.5 text-xs font-semibold text-cyan-700">
                    <Building2 className="h-3 w-3" />
                    {data.branches.find(b => b.id === activeBranchId)?.name}
                  </span>
                </div>
              </div>

              {continueWO.description && (
                <div className="rounded-lg border border-blue-100 bg-blue-50 p-3">
                  <p className="text-xs font-semibold text-blue-800">Keluhan Pelanggan</p>
                  <p className="mt-0.5 text-sm text-blue-900">{continueWO.description}</p>
                </div>
              )}

              {continueWO.services.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-medium text-gray-700">Rekomendasi dari pengecekan ({continueWO.services.length} item)</p>
                  <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-gray-200 p-2">
                    {continueWO.services.map(s => (
                      <div key={s.id} className="flex justify-between text-xs">
                        <span className="text-gray-700">{s.name} ×{s.qty}</span>
                        <span className="font-medium text-gray-900">Rp {(s.price * s.qty).toLocaleString('id-ID')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-3 text-xs text-cyan-800">
                <p className="mb-1 font-semibold">Yang akan terjadi:</p>
                <ul className="list-inside list-disc space-y-0.5 text-cyan-700">
                  <li>WO baru dibuat di <strong>{data.branches.find(b => b.id === activeBranchId)?.name}</strong> dengan status <strong>Proses</strong></li>
                  <li>Data pelanggan, kendaraan, keluhan & rekomendasi <strong>tersalin otomatis</strong></li>
                  <li>{continueWO.woNumber} ditandai <strong>"sudah dilanjutkan"</strong> dan tidak akan ditagih</li>
                  <li>Stok & omzet nanti masuk ke cabang ini saat difakturkan</li>
                </ul>
              </div>

              <div className="flex justify-end gap-3 border-t border-gray-200 pt-4">
                <button type="button" onClick={() => setContinueWO(null)} className="rounded-lg border border-gray-300 px-5 py-2.5 font-medium text-gray-700 hover:bg-gray-50">Batal</button>
                <button
                  type="button"
                  onClick={submitContinue}
                  className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-6 py-2.5 font-semibold text-white shadow-lg shadow-cyan-500/30 hover:opacity-90"
                >
                  <ArrowLeftRight className="h-4 w-4" /> Buat WO Lanjutan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== Edit Template Keluhan Modal ===== */}
      {showComplaintEditor && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between rounded-t-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-4 text-white">
              <div>
                <h3 className="text-lg font-bold">Edit List Keluhan</h3>
                <p className="text-sm text-blue-100">Template ini muncul sebagai chip di field Keterangan WO.</p>
              </div>
              <button onClick={() => setShowComplaintEditor(false)} className="rounded-lg p-2 hover:bg-white/20">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-6">
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                Perubahan list keluhan disimpan di browser pengguna ini. Untuk mode database penuh, nanti bisa kita pindahkan ke tabel template agar sama di semua komputer.
              </div>

              {/* Add new */}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newComplaintTemplate}
                  onChange={(e) => setNewComplaintTemplate(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addComplaintTemplate(); } }}
                  placeholder="Tambah template baru, mis: AC hidup mati sendiri"
                  className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                />
                <button
                  type="button"
                  onClick={addComplaintTemplate}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  <Plus className="h-4 w-4" /> Tambah
                </button>
              </div>

              {/* Editable list */}
              <div className="max-h-80 space-y-2 overflow-y-auto rounded-lg border border-gray-200 p-2">
                {complaintTemplateDraft.map((template, index) => (
                  <div key={index} className="flex items-center gap-2 rounded-lg bg-gray-50 p-2">
                    <input
                      type="text"
                      value={template}
                      onChange={(e) => updateComplaintTemplate(index, e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); finishComplaintEditor(); } if (e.key === 'Escape') setShowComplaintEditor(false); }}
                      className="flex-1 rounded border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => deleteComplaintTemplate(index)}
                      className="rounded-lg p-2 text-red-600 hover:bg-red-100"
                      title="Hapus template"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-between gap-3 border-t border-gray-200 pt-4">
                <button
                  type="button"
                  onClick={resetComplaintTemplates}
                  className="rounded-lg border border-amber-300 px-4 py-2 text-sm font-medium text-amber-700 hover:bg-amber-50"
                >
                  Reset Default
                </button>
                <button
                  type="button"
                  onClick={finishComplaintEditor}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  <Save className="h-4 w-4" /> Selesai
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Editor rincian layanan: pola Accurate, dipakai sama di desktop dan HP. */}
      {serviceEditor && activeServiceEditorItem && (
        <div data-wo-service-editor className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 sm:items-center sm:p-3" role="dialog" aria-modal="true" aria-label={`Edit rincian ${serviceReceiptName(activeServiceEditorItem)}`}>
          <section className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-xl bg-white shadow-2xl sm:rounded-lg">
            <header className="flex items-center justify-between bg-[#12386b] px-4 py-2.5 text-white">
              <div className="flex min-w-0 items-center gap-2">
                <Edit className="h-5 w-5 flex-shrink-0" />
                <div className="min-w-0">
                  <h3 className="truncate font-semibold">Rincian Barang / Jasa</h3>
                  <p className="truncate text-xs text-blue-100">{serviceItemCode(activeServiceEditorItem)} · {serviceReceiptName(activeServiceEditorItem)}</p>
                </div>
              </div>
              <button type="button" onClick={closeServiceEditor} className="rounded p-1 hover:bg-white/10" aria-label="Tutup rincian"><X className="h-5 w-5" /></button>
            </header>
            <div className="flex border-b border-gray-300 px-3 pt-1 text-sm" role="tablist" aria-label="Bagian rincian barang atau jasa">
              <button
                type="button"
                role="tab"
                data-wo-service-editor-tab="details"
                aria-selected={serviceEditorTab === 'details'}
                onClick={() => setServiceEditorTab('details')}
                className={`border-b-2 px-3 py-2 font-medium ${serviceEditorTab === 'details' ? 'border-red-500 text-red-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
              >
                Rincian
              </button>
              <button
                type="button"
                role="tab"
                data-wo-service-editor-tab="info"
                aria-selected={serviceEditorTab === 'info'}
                onClick={() => setServiceEditorTab('info')}
                className={`border-b-2 px-4 py-2 font-medium ${serviceEditorTab === 'info' ? 'border-red-500 text-red-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
              >
                Info lainnya
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3 text-sm sm:p-4">
              {serviceEditorReadOnly && (
                <div className="mb-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Rincian ditampilkan dalam mode lihat karena WO terkunci atau berada di cabang lain.
                </div>
              )}
              {serviceEditorTab === 'details' ? (
                <div data-wo-service-editor-summary className="grid grid-cols-[112px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2 sm:grid-cols-[168px_minmax(0,1fr)] sm:gap-x-3">
                  <span className="text-xs text-gray-600 sm:text-sm">Kode #</span>
                  <div className="flex h-9 min-w-0 items-center justify-between gap-2 rounded border border-gray-300 bg-gray-50 px-3">
                    <span title={`Kode ${serviceItemCode(activeServiceEditorItem)}`} className="min-w-0 truncate font-mono font-semibold text-cyan-700">{serviceItemCode(activeServiceEditorItem)}</span>
                    {activeServiceEditorMaster?.type === 'Persediaan' ? (
                      <span className="flex-none text-xs text-gray-500">Bisa dijual: <b className={typeof activeServiceEditorSellableStock === 'number' && activeServiceEditorSellableStock > 0 ? 'text-emerald-700' : 'text-amber-700'}>{typeof activeServiceEditorSellableStock === 'number' ? activeServiceEditorSellableStock.toLocaleString('id-ID') : '—'}</b></span>
                    ) : (
                      <span className="flex-none rounded bg-slate-200 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700">{activeServiceEditorMaster?.type || 'Manual'}</span>
                    )}
                  </div>
                  <span className="text-xs text-gray-600 sm:text-sm">Nama Barang / Jasa</span>
                  <div title={activeServiceEditorMasterName} className="flex h-9 min-w-0 items-center truncate rounded border border-gray-300 bg-gray-50 px-3 font-medium text-gray-800">{activeServiceEditorMasterName}</div>
                  <label htmlFor="wo-service-description" className="text-xs text-gray-600 sm:text-sm">Keterangan baris</label>
                  <input
                    id="wo-service-description"
                    value={serviceEditor.description}
                    onChange={(event) => setServiceEditor(previous => previous ? { ...previous, description: event.target.value } : previous)}
                    disabled={serviceEditorReadOnly}
                    placeholder="Keterangan tambahan (opsional)"
                    className="h-9 min-w-0 rounded border border-gray-300 bg-white px-3 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-600"
                  />
                  <label htmlFor="wo-service-qty" className="text-xs text-gray-600 sm:text-sm">Kuantitas</label>
                  <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_96px] gap-2">
                    <input
                      id="wo-service-qty"
                      type="number"
                      inputMode="numeric"
                      min="1"
                      step="1"
                      value={serviceEditor.qty}
                      onChange={(event) => setServiceEditor(previous => previous ? { ...previous, qty: event.target.value } : previous)}
                      disabled={serviceEditorReadOnly}
                      className="h-9 min-w-0 rounded border border-gray-300 px-3 text-right tabular-nums outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                    <div title="Satuan dari Master Barang & Jasa" className="flex h-9 items-center justify-center truncate rounded border border-gray-300 bg-gray-50 px-2 text-center font-semibold uppercase text-gray-700">{activeServiceEditorUnit}</div>
                  </div>
                  <label htmlFor="wo-service-price" className="text-xs text-gray-600 sm:text-sm">@Harga</label>
                  <div className="flex h-9 min-w-0 rounded border border-gray-300 bg-white focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500">
                    <span className="flex w-11 flex-none items-center justify-center border-r border-gray-200 text-gray-500">Rp</span>
                    <input
                      id="wo-service-price"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      value={serviceEditor.price}
                      readOnly={isGoodwill(formData)}
                      onChange={(event) => setServiceEditor(previous => previous ? { ...previous, price: event.target.value } : previous)}
                      disabled={serviceEditorReadOnly}
                      className="min-w-0 flex-1 px-3 text-right tabular-nums outline-none disabled:bg-gray-100 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                  </div>
                  <span className="text-xs text-gray-600 sm:text-sm">Total Harga</span>
                  <strong className="flex h-9 items-center justify-end rounded border border-gray-300 bg-gray-50 px-3 text-base tabular-nums">
                    Rp {(Math.max(1, Math.round(Number(serviceEditor.qty) || 1)) * Math.max(0, Number(serviceEditor.price) || 0)).toLocaleString('id-ID')}
                  </strong>
                </div>
              ) : (
                <div data-wo-service-editor-info className="space-y-3">
                  <p className="rounded border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">Informasi barang berasal dari Master Barang & Jasa saat ini. Isi paket mengikuti baris historis pada WO.</p>
                  <div className="grid grid-cols-[112px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2 sm:grid-cols-[168px_minmax(0,1fr)] sm:gap-x-3">
                    <span className="text-xs text-gray-600 sm:text-sm">Barcode</span>
                    <div title={`Barcode ${activeServiceEditorMaster?.barcode?.trim() || 'belum tersedia'}`} className="flex h-9 min-w-0 items-center truncate rounded border border-gray-300 bg-gray-50 px-3 font-mono text-gray-700">{activeServiceEditorMaster?.barcode?.trim() || '—'}</div>
                    <span className="text-xs text-gray-600 sm:text-sm">Jenis / Kategori</span>
                    <div className="flex min-h-9 min-w-0 items-center gap-2 rounded border border-gray-300 bg-gray-50 px-3">
                      <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700">{activeServiceEditorMaster?.type || 'Manual'}</span>
                      <span className="min-w-0 truncate text-gray-700">{activeServiceEditorMaster?.categoryName || 'Tanpa kategori'}</span>
                    </div>
                    <span className="text-xs text-gray-600 sm:text-sm">Gudang / Stok</span>
                    <div className="min-w-0 rounded border border-gray-300 bg-gray-50 px-3 py-2">
                      <p className="truncate text-gray-700">{activeServiceEditorWarehouseLabel}</p>
                      {activeServiceEditorMaster?.type === 'Persediaan' && (
                        <p className="mt-0.5 text-xs text-gray-500">Stok cabang <b className="text-gray-700">{activeServiceEditorHasBranchStock && typeof activeServiceEditorStock === 'number' ? `${activeServiceEditorStock.toLocaleString('id-ID')} ${activeServiceEditorUnit}` : '—'}</b> · Bisa dijual <b className={typeof activeServiceEditorSellableStock === 'number' && activeServiceEditorSellableStock > 0 ? 'text-emerald-700' : 'text-amber-700'}>{typeof activeServiceEditorSellableStock === 'number' ? `${activeServiceEditorSellableStock.toLocaleString('id-ID')} ${activeServiceEditorUnit}` : '—'}</b></p>
                      )}
                    </div>
                    <span className="text-xs text-gray-600 sm:text-sm">Penjual / Teknisi</span>
                    <div className="flex min-h-9 items-center rounded border border-gray-300 bg-gray-50 px-3 text-gray-700">{activeServiceEditorTechnician}</div>
                    <span className="self-start pt-2 text-xs text-gray-600 sm:text-sm">Kecocokan Kendaraan</span>
                    <div className="max-h-28 space-y-1 overflow-y-auto rounded border border-gray-300 bg-gray-50 px-3 py-2 text-xs text-gray-700">
                      {activeServiceEditorCompatibilities.length > 0 ? activeServiceEditorCompatibilities.map(row => (
                        <p key={formatVehicleCompatibility(row)}>{formatVehicleCompatibility(row)}</p>
                      )) : <p className="text-gray-500">Belum ditentukan di Master Barang & Jasa</p>}
                    </div>
                  </div>
                  {activeServiceEditorMembers.length > 0 && (
                    <div className="rounded border border-purple-200 bg-purple-50 p-3">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-purple-700">Isi Paket</p>
                      <div className="space-y-1 text-xs text-slate-700">
                        {activeServiceEditorMembers.map(member => (
                          <p key={member.id}><span className="font-mono text-purple-600">{serviceItemCode(member)}</span> · {serviceReceiptName(member)} ×{member.qty}</p>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            <footer className="flex items-center justify-between gap-3 border-t border-gray-300 p-3 sm:px-4">
              {!serviceEditorReadOnly ? (
                <button type="button" onClick={removeServiceFromEditor} className="inline-flex h-9 items-center gap-2 rounded border border-red-300 px-3 font-semibold text-red-700 hover:bg-red-50"><Trash2 className="h-4 w-4" /> Hapus Baris</button>
              ) : <span />}
              <div className="flex gap-2">
                <button type="button" onClick={closeServiceEditor} className="h-9 rounded border border-gray-300 px-4 font-semibold text-gray-700 hover:bg-gray-50">{serviceEditorReadOnly ? 'Tutup' : 'Batal'}</button>
                {!serviceEditorReadOnly && <button type="button" onClick={saveServiceEditor} className="h-9 rounded bg-blue-800 px-4 font-semibold text-white hover:bg-blue-700">Simpan Rincian</button>}
              </div>
            </footer>
          </section>
        </div>
      )}

      {/* Rincian barang/jasa dari baris WO */}
      {linkedServiceDetail && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-3" role="dialog" aria-modal="true" aria-label={`Rincian ${serviceReceiptName(linkedServiceDetail)}`}>
          <section className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col overflow-hidden rounded-lg bg-white shadow-2xl">
            <header className="flex items-center justify-between bg-[#12386b] px-4 py-3 text-white">
              <div className="flex items-center gap-2"><Edit className="h-5 w-5" /><h3 className="font-semibold">Rincian Barang</h3></div>
              <button type="button" onClick={() => setLinkedServiceDetail(null)} className="rounded p-1 hover:bg-white/10" aria-label="Tutup"><X className="h-5 w-5" /></button>
            </header>
            <div className="flex border-b border-gray-300 px-3 pt-2 text-sm">
              <button type="button" onClick={() => setLinkedServiceDetailTab('detail')} className={`px-3 py-2 ${linkedServiceDetailTab === 'detail' ? 'border-b-2 border-red-500 font-medium text-red-600' : 'text-gray-500'}`}>Rincian Barang</button>
              <button type="button" onClick={() => setLinkedServiceDetailTab('info')} className={`px-4 py-2 ${linkedServiceDetailTab === 'info' ? 'border-b-2 border-red-500 font-medium text-red-600' : 'text-gray-500'}`}>Info lainnya</button>
              <button type="button" onClick={() => setLinkedServiceDetailTab('defer')} className={`px-4 py-2 ${linkedServiceDetailTab === 'defer' ? 'border-b-2 border-red-500 font-medium text-red-600' : 'text-gray-500'}`}>Penangguhan</button>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5 text-sm">
             {linkedServiceDetailTab === 'detail' && <div className="grid grid-cols-[150px_minmax(0,1fr)] items-center gap-3">
                <span>Kode #</span>
                <button type="button" onClick={() => linkedServiceMaster && window.location.assign(`/items?view=${encodeURIComponent(linkedServiceMaster.id)}`)} disabled={!linkedServiceMaster} className="w-fit font-mono font-semibold text-cyan-600 hover:underline disabled:cursor-default disabled:no-underline">{serviceItemCode(linkedServiceDetail)}</button>
                <span>Nama Barang</span><div className="rounded border border-gray-300 bg-white px-3 py-2 font-medium shadow-sm">{serviceReceiptName(linkedServiceDetail)}</div>
                <span>Kuantitas</span><div className="flex items-center justify-end rounded border border-gray-300 bg-white px-3 py-2 tabular-nums">{linkedServiceDetail.qty}</div>
                <span>Satuan</span><div className="rounded border border-gray-300 bg-gray-50 px-3 py-2">{linkedServiceMaster?.unit || (linkedServiceMaster?.type === 'Jasa' ? 'JASA' : 'PCS')}</div>
              </div>}
             {linkedServiceDetailTab === 'info' && <div className="grid grid-cols-[150px_minmax(0,1fr)] items-center gap-3">
                <span>Kategori</span><div className="rounded border border-gray-300 bg-gray-50 px-3 py-2">{linkedServiceMaster?.categoryName || '-'}</div>
                <span>Merek</span><div className="rounded border border-gray-300 bg-gray-50 px-3 py-2">{linkedServiceMaster?.brand || 'Tanpa merek'}</div>
                <span>Kecocokan</span><div className="rounded border border-gray-300 bg-gray-50 px-3 py-2 text-xs">{linkedServiceMaster?.vehicleCompatibilities?.length ? linkedServiceMaster.vehicleCompatibilities.map(formatVehicleCompatibility).join(', ') : 'Belum ditentukan'}</div>
                <span>Keterangan</span><div className="rounded border border-gray-300 bg-gray-50 px-3 py-2">{linkedServiceMaster?.description || 'Belum ada keterangan barang.'}</div>
              </div>}
             {linkedServiceDetailTab === 'defer' && <p className="rounded border border-amber-200 bg-amber-50 p-4 text-amber-800">Penangguhan digunakan untuk mencatat barang yang membutuhkan tindak lanjut.</p>}
            </div>
            <footer className="flex justify-end border-t border-gray-300 p-4">
              <button type="button" onClick={() => setLinkedServiceDetail(null)} className="rounded bg-blue-800 px-6 py-2 font-semibold text-white hover:bg-blue-700">Lanjut</button>
            </footer>
          </section>
        </div>
      )}

      {/* Quick Add Item Modal */}
      {showQuickAddItem && (
        <div className="fixed inset-[5%] z-[60] flex items-start justify-center pointer-events-none">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md pointer-events-auto border-2 border-green-500">
            <div className="bg-gradient-to-r from-green-600 to-emerald-600 text-white px-6 py-4 rounded-t-xl flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Plus className="h-5 w-5" />
                <h3 className="text-lg font-bold">Tambah Barang/Jasa Baru</h3>
              </div>
              <button onClick={() => setShowQuickAddItem(false)} className="rounded-lg p-1.5 hover:bg-white/20"><X className="h-5 w-5" /></button>
            </div>
            <div className="p-5 space-y-3">
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-2 text-xs text-blue-700">
                💡 Item akan otomatis tersimpan ke <strong>Master Barang & Jasa</strong> dan langsung masuk ke WO ini.
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Jenis *</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Jasa', 'Persediaan', 'Non Persediaan'] as const).map(t => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setQuickItemForm({ ...quickItemForm, type: t, unit: t === 'Jasa' ? 'JASA' : 'PCS' })}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                        quickItemForm.type === t
                          ? 'border-green-500 bg-green-50 text-green-700'
                          : 'border-gray-300 bg-white text-gray-600 hover:border-gray-400'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nama Barang/Jasa *</label>
                <input
                  autoFocus
                  type="text"
                  value={quickItemForm.name}
                  onChange={(e) => setQuickItemForm({ ...quickItemForm, name: e.target.value.toUpperCase() })}
                  placeholder="Mis: ISI FREON R134A"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 uppercase outline-none focus:border-green-500 focus:ring-2 focus:ring-green-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Satuan</label>
                  <select
                    value={quickItemForm.unit}
                    onChange={(e) => setQuickItemForm({ ...quickItemForm, unit: e.target.value })}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 bg-white outline-none focus:border-green-500"
                  >
                    {['PCS', 'SET', 'CAN', 'BOTOL', 'LITER', 'JASA', 'UNIT'].map(u => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Harga Jual</label>
                  <input
                    type="number"
                    min="0"
                    value={quickItemForm.sellingPrice}
                    onChange={(e) => setQuickItemForm({ ...quickItemForm, sellingPrice: parseInt(e.target.value) || 0 })}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-green-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Kategori</label>
                <select
                  value={quickItemForm.categoryId}
                  onChange={(e) => setQuickItemForm({ ...quickItemForm, categoryId: e.target.value })}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 bg-white outline-none focus:border-green-500"
                >
                  <option value="">Auto (kategori pertama)</option>
                  {data.itemCategories.filter(c => c.isActive).map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="border-t border-gray-200 p-4 flex gap-2 justify-end">
              <button type="button" onClick={() => setShowQuickAddItem(false)} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">Batal</button>
              <button type="button" onClick={handleQuickAddItem} className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700">
                <Save className="w-4 h-4" /> Simpan & Tambahkan ke WO
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Invoice Confirmation Modal */}
      {invoiceWO && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-hidden bg-black/50 p-2 sm:items-center sm:p-4">
          <div className="flex max-h-[calc(100dvh-1rem)] w-full max-w-md flex-col overflow-hidden rounded-xl bg-white shadow-2xl sm:max-h-[calc(100dvh-2rem)]">
            <div className="flex flex-shrink-0 items-center justify-between rounded-t-xl bg-gradient-to-r from-green-600 to-emerald-600 px-6 py-4">
              <div className="flex items-center gap-3 text-white">
                <Receipt className="w-6 h-6" />
                <div>
                  <h3 className="text-lg font-semibold">Buat Faktur dari WO</h3>
                  <p className="text-sm text-green-100">{invoiceWO.woNumber}</p>
                </div>
              </div>
              <button
                onClick={() => setInvoiceWO(null)}
                className="p-2 hover:bg-white/20 rounded-lg transition-colors text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-6">
              <div className="rounded-lg bg-gray-50 p-4 space-y-2">
                <div className="flex items-start justify-between gap-3 text-sm">
                  <span className="text-gray-500">Pelanggan</span>
                  <span className="text-right font-medium text-gray-900">
                    <span className="block">{invoiceWO.customerName}</span>
                    <span className="block text-xs font-normal text-gray-500">{customerPhoneForWO(invoiceWO)}</span>
                  </span>
                </div>
                <div className="flex items-start justify-between gap-3 text-sm">
                  <span className="text-gray-500">Kendaraan</span>
                  <span className="max-w-[70%] text-right font-medium text-gray-900">
                    <span className="block font-mono">{invoiceWO.plateNumber}</span>
                    <span className="block text-xs font-normal text-gray-500">{invoiceWO.vehicleInfo || 'Data kendaraan belum lengkap'}</span>
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Jumlah Layanan</span>
                  <span className="font-medium text-gray-900">{invoiceWO.services.length} item</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-gray-200">
                  <span className="font-semibold text-gray-900">Total Tagihan</span>
                  <span className="text-lg font-bold text-green-600">
                    Rp {invoiceWO.total.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>

              {invoiceStockLines.length>0&&<div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3"><div className="mb-2 flex items-center justify-between gap-2"><div><h4 className="text-sm font-semibold text-blue-950">Gudang Pengeluaran Stok</h4><p className="text-xs text-blue-700">Pilih gudang untuk setiap barang. Stok kurang tetap dapat diposting dan akan menjadi negatif.</p></div><Building2 className="h-5 w-5 shrink-0 text-blue-700"/></div><div className="space-y-2">{invoiceStockLines.map(line=>{const requirement=invoiceStockRequirements.find(row=>row.itemId===line.item.id&&row.warehouseId===line.warehouseId);const enough=Boolean(line.warehouseId&&requirement&&requirement.available>=requirement.required);const ending=(requirement?.available||0)-(requirement?.required||line.service.qty);return <div key={line.service.id} className={`rounded border bg-white p-2 ${enough?'border-emerald-200':'border-amber-300'}`}><div className="mb-1 flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate text-sm font-semibold text-gray-900">{line.item.code} · {line.item.name}</p><p className={`text-xs font-medium ${enough?'text-emerald-700':'text-amber-700'}`}>Butuh {line.service.qty} {line.item.unit} · Stok {requirement?.available||0} {line.item.unit} · Setelah faktur {ending} {line.item.unit}</p></div><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${enough?'bg-emerald-100 text-emerald-700':'bg-amber-100 text-amber-800'}`}>{enough?'CUKUP':'AKAN NEGATIF'}</span></div><select aria-label={`Gudang untuk ${line.item.name}`} value={line.warehouseId} onChange={event=>{setInvoiceItemWarehouses(current=>({...current,[line.service.id]:event.target.value}));setInvoiceStockError('')}} className="h-9 w-full rounded border border-gray-300 bg-white px-2 text-sm"><option value="">Pilih gudang...</option>{invoiceWarehouses.map(warehouse=>{const stock=data.warehouseStocks.find(row=>row.warehouseId===warehouse.id&&row.itemId===line.item.id)?.quantity||0;return <option key={warehouse.id} value={warehouse.id}>{warehouse.name} · Stok {stock} {line.item.unit}</option>})}</select></div>})}</div></div>}

              {invoiceHasStockShortage&&<div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-800"><AlertTriangle className="mr-2 inline h-4 w-4"/>Stok tidak mencukupi. Faktur tetap dapat dibuat dan saldo gudang akan tercatat negatif.</div>}

              {invoiceStockError&&<div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm font-medium text-red-700"><AlertTriangle className="mr-2 inline h-4 w-4"/>{invoiceStockError}</div>}

              <div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">No. Nota Fisik <span className="text-xs font-normal text-gray-400">(opsional, unik)</span></label>
                    <input value={invoiceManualReceiptNumber} onChange={(event) => setInvoiceManualReceiptNumber(event.target.value.toUpperCase())} maxLength={50} placeholder="Sesuai nota asli" className="app-field h-10 w-full px-3 text-sm font-semibold uppercase" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Tanggal Faktur</label>
                    <IndonesianDateInput max={localDateKey()} disabled={!invoiceDateUnlocked} value={invoiceDate} onChange={setInvoiceDate} className="h-10 w-full" />
                    <p className="mt-1 text-xs font-medium text-gray-600">{formatBusinessDate(invoiceDate)}</p>
                    <button type="button" onClick={() => hasPermission('invoice:backdate') ? setInvoiceDateUnlocked(v => !v) : showAccurateNotice('Tidak memiliki hak ubah tanggal faktur.')} className="text-xs font-semibold text-blue-600 mt-1">Buka tanggal</button>
                  </div>
                  {invoicePayment > 0 && <div>
                    <label className="block text-sm font-medium mb-1">Tanggal Pembayaran</label>
                    <IndonesianDateInput min={invoiceDate} max={localDateKey()} disabled={!invoicePaymentDateUnlocked} value={invoicePaymentDate} onChange={setInvoicePaymentDate} className="h-10 w-full" />
                    <p className="mt-1 text-xs font-medium text-gray-600">{formatBusinessDate(invoicePaymentDate)}</p>
                    <button type="button" onClick={() => hasPermission('payment:backdate') ? setInvoicePaymentDateUnlocked(v => !v) : showAccurateNotice('Tidak memiliki hak ubah tanggal pembayaran.')} className="text-xs font-semibold text-blue-600 mt-1">Buka tanggal</button>
                  </div>}
                </div>
                {data.settings.security.requireBackdateReason !== false && (invoiceDate < localDateKey() || (invoicePayment > 0 && invoicePaymentDate < localDateKey())) && (
                  <input required value={invoiceBackdateReason} onChange={(e) => setInvoiceBackdateReason(e.target.value)} placeholder="Alasan transaksi tanggal mundur" className="w-full mb-4 px-3 py-2 border border-amber-400 bg-amber-50 rounded-lg" />
                )}
                <label className="block text-sm font-semibold text-gray-700 mb-2">Rincian Pembayaran</label>
                <div className="space-y-3">
                  <div className="grid grid-cols-[110px_1fr] items-center gap-3">
                    <span className="px-1 text-sm font-medium text-gray-700">Tunai</span>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">Rp</span>
                      <input
                        aria-label="Jumlah pembayaran tunai"
                        type="text"
                        inputMode="numeric"
                        value={formatPaymentInput(invoiceCashPayment)}
                        onChange={(e) => setInvoiceCashPayment(parsePaymentInput(e.target.value))}
                        placeholder="0"
                        className="w-full rounded-lg border border-gray-300 py-2.5 pl-10 pr-4 text-right font-semibold tabular-nums outline-none focus:border-green-500 focus:ring-2 focus:ring-green-500"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-[110px_1fr] items-center gap-3">
                    <span className="px-1 text-sm font-medium text-gray-700">Transfer</span>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">Rp</span>
                      <input
                        aria-label="Jumlah pembayaran transfer"
                        type="text"
                        inputMode="numeric"
                        value={formatPaymentInput(invoiceTransferPayment)}
                        onChange={(e) => setInvoiceTransferPayment(parsePaymentInput(e.target.value))}
                        placeholder="0"
                        className="w-full rounded-lg border border-gray-300 py-2.5 pl-10 pr-4 text-right font-semibold tabular-nums outline-none focus:border-green-500 focus:ring-2 focus:ring-green-500"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <div className="flex justify-between text-sm"><span className="text-gray-600">Total pembayaran</span><strong>Rp {invoicePayment.toLocaleString('id-ID')}</strong></div>
                <div className="mt-1 flex justify-between text-sm"><span className="text-gray-600">Total tagihan</span><strong>Rp {invoiceWO.total.toLocaleString('id-ID')}</strong></div>
                <div className={`mt-2 flex justify-between border-t pt-2 text-sm font-semibold ${invoicePayment === invoiceWO.total ? 'text-green-700' : invoicePayment > invoiceWO.total ? 'text-red-600' : 'text-amber-700'}`}>
                  <span>{invoicePayment > invoiceWO.total ? 'Kelebihan' : 'Sisa tagihan'}</span><span>Rp {Math.abs(invoiceWO.total - invoicePayment).toLocaleString('id-ID')}</span>
                </div>
                <div className="flex gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => { setInvoiceCashPayment(invoiceWO.total); setInvoiceTransferPayment(0); }}
                    className="flex-1 py-1.5 text-xs border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    Bayar Lunas Tunai
                  </button>
                  <button
                    type="button"
                    onClick={() => { setInvoiceCashPayment(0); setInvoiceTransferPayment(0); }}
                    className="flex-1 py-1.5 text-xs border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    Belum Bayar
                  </button>
                </div>
                <p className={`mt-2 text-sm font-medium ${invoicePayment === invoiceWO.total ? 'text-green-600' : invoicePayment > invoiceWO.total ? 'text-red-600' : 'text-yellow-600'}`}>
                  Status: {invoicePayment === invoiceWO.total ? 'Lunas' : invoicePayment === 0 ? 'Belum Lunas' : invoicePayment > invoiceWO.total ? 'Melebihi tagihan' : `Sebagian (sisa Rp ${(invoiceWO.total - invoicePayment).toLocaleString('id-ID')})`}
                </p>
              </div>
            </div>

            <div className="flex flex-shrink-0 items-center justify-end gap-2 border-t border-gray-200 bg-white px-4 py-3 sm:gap-3 sm:px-6 sm:py-4">
              <button
                type="button"
                onClick={() => setInvoiceWO(null)}
                className="px-4 py-2.5 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 text-sm font-medium transition-colors sm:px-5"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleCreateInvoice}
                disabled={isCreatingInvoice||invoiceStockLines.some(line=>!line.warehouseId)}
                title={invoiceHasStockShortage?'Buat faktur dan izinkan saldo stok menjadi negatif':'Buat faktur'}
                className="inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg bg-green-600 px-3 py-2.5 text-xs font-medium text-white shadow-lg shadow-green-600/20 transition-colors hover:bg-green-700 disabled:bg-gray-400 sm:flex-none sm:gap-2 sm:px-5 sm:text-sm"
              >
                <Receipt className="w-4 h-4" />
                {isCreatingInvoice ? 'Menyimpan...' : invoicePayment === 0 ? 'Buat Faktur' : invoicePayment >= invoiceWO.total ? 'Buat Faktur & Bayar' : 'Buat Faktur & Catat Pembayaran'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </div>
  );
}
