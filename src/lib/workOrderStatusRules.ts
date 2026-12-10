import type { WOStatus } from '../types';

/**
 * Cermin dari api/work-order-rules.json untuk validasi lebih awal di klien.
 * Server tetap yang berwenang; tests/work-order-rules-contract.test.mjs
 * memastikan isi di bawah sama dengan JSON dan keputusan PHP.
 */
export const WORK_ORDER_STATUS_TRANSITIONS: Record<WOStatus, readonly WOStatus[]> = {
  Register: ['Proses', 'Closed'],
  Proses: ['Selesai', 'Closed'],
  Selesai: ['Proses', 'Closed'],
  Closed: [],
};

export const STATUSES_REQUIRING_TECHNICIAN: readonly WOStatus[] = ['Proses', 'Selesai'];
export const STATUSES_REQUIRING_SERVICES: readonly WOStatus[] = ['Proses', 'Selesai'];

export const COMPLETION_MEASUREMENT_SETS: readonly (readonly string[])[] = [
  ['diagnosisTemperature', 'diagnosisLp', 'diagnosisHp'],
  ['finalTemperature', 'finalLp', 'finalHp'],
];

/** Perpindahan status (bukan edit di status yang sama; itu ditangani idempoten oleh pemanggil). */
export const isStatusTransitionAllowed = (from: WOStatus, to: WOStatus): boolean =>
  (WORK_ORDER_STATUS_TRANSITIONS[from] ?? []).includes(to);

export const statusRequiresTechnician = (status: WOStatus): boolean => STATUSES_REQUIRING_TECHNICIAN.includes(status);

export const statusRequiresServices = (status: WOStatus): boolean => STATUSES_REQUIRING_SERVICES.includes(status);

const NUMERIC_TEXT = /^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?\s*$/;

/** Sama dengan workOrderMeasurementValueValid() di PHP: kosong dan teks non-angka ditolak. */
export const isMeasurementValue = (value: unknown): boolean => {
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'string') return NUMERIC_TEXT.test(value);
  return false;
};
