import type { CustomerPerson } from '../types';

export interface QuickContactForm {
  name: string;
  phone: string;
  description: string;
}

export const EMPTY_QUICK_CONTACT: QuickContactForm = { name: '', phone: '', description: '' };

/** Payload `customer-people` untuk kontak tambahan yang dibuat dari editor WO. */
export function quickContactPayload(customerId: string, form: QuickContactForm) {
  return {
    customerId,
    name: form.name.trim().toUpperCase(),
    phone: form.phone.trim(),
    relationshipLabel: form.description.trim(),
    roles: [],
    vehicleAssignments: [],
    isActive: true,
    isPrimaryPic: false,
    isBillingContact: false,
  };
}

/** Field form WO saat kontak kunjungan dipilih; tanpa kontak berarti kosongkan pengemudi. */
export function visitContactPatch(person: Pick<CustomerPerson, 'id' | 'name' | 'phone'> | undefined) {
  return {
    driverContactId: person?.id || '',
    driverName: person?.name || '',
    driverPhone: person?.phone || '',
  };
}

/** Kontak yang sudah dipakai WO tidak bisa dihapus; payload ini menonaktifkannya. */
export function deactivatedContactPayload(person: CustomerPerson) {
  return {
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
  };
}

interface ContactFields {
  driverContactId: string;
  driverName: string;
  driverPhone: string;
  approvalContactId: string;
  billingContactId: string;
}

/** Lepas kontak yang baru dihapus dari form; persetujuan dan tagihan kembali ke kontak utama. */
export function clearRemovedContact<T extends ContactFields>(form: T, personId: string, primaryContactId: string): T {
  return {
    ...form,
    ...(form.driverContactId === personId && { driverContactId: '', driverName: '', driverPhone: '' }),
    ...(form.approvalContactId === personId && { approvalContactId: primaryContactId }),
    ...(form.billingContactId === personId && { billingContactId: primaryContactId }),
  };
}
