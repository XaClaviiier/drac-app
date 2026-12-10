import type { BillingTreatment, WOStatus, WorkOrderService } from '../../types';

/** Faktur dan pembayaran yang terkait WO, dimuat terpisah untuk tab Pembayaran dan timeline. */
export type WorkOrderFinancialTimeline = {
  woId: string;
  invoice: null | { id: string; invoiceNumber: string; date: string; total: number; payment: number; status: string; billingTreatment?: BillingTreatment; createdAt?: string; updatedAt?: string };
  payments: Array<{ id: string; paymentNumber: string; date: string; amount: number; paymentMethod: string; accountName?: string; createdByName?: string; createdAt?: string }>;
  paymentAudits: Array<{ id: string; paymentNumber: string; action: string; reason?: string; amount: number; paymentMethod?: string; accountName?: string; userName?: string; createdAt?: string }>;
  canViewPayments: boolean;
};

/** Draf form editor WO (kanvas Data Baru). Bentuknya sama dengan state `formData` di halaman WO. */
export type WorkOrderEditorForm = {
  billingTreatment: BillingTreatment;
  date: string;
  transactionTime: string;
  customerRefId: string;
  customerId: string;
  customerName: string;
  vehicleRefId: string;
  plateNumber: string;
  vehicleInfo: string;
  driverContactId: string;
  driverName: string;
  driverPhone: string;
  approvalContactId: string;
  billingContactId: string;
  description: string;
  complaintComment: string;
  quotationNote: string;
  diagnosisTemperature: number | undefined;
  diagnosisLp: number | undefined;
  diagnosisHp: number | undefined;
  finalTemperature: number | undefined;
  finalLp: number | undefined;
  finalHp: number | undefined;
  estimatedDurationMinutes: number | undefined;
  services: WorkOrderService[];
  findings: string;
  notes: string;
  technicianId: string;
  technicianName: string;
  assistantTechnicianIds: string[];
  assistantTechnicianNames: string[];
  status: WOStatus;
};
