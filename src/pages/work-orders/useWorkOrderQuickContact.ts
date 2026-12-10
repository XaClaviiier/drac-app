import { useState, type Dispatch, type SetStateAction } from 'react';
import { api } from '../../lib/apiClient';
import {
  clearRemovedContact, deactivatedContactPayload, EMPTY_QUICK_CONTACT, quickContactPayload, visitContactPatch, type QuickContactForm,
} from '../../lib/workOrderQuickContact';
import type { Customer, CustomerPerson } from '../../types';
import type { WorkOrderEditorForm } from './workOrderEditorTypes';

interface Options {
  customerRefId: string;
  selectedCustomer: Customer | null;
  customerPeople: CustomerPerson[];
  setFormData: Dispatch<SetStateAction<WorkOrderEditorForm>>;
  showAccurateNotice: (message: string, title?: string) => void;
  askAccurateConfirmation: (options: { title: string; message: string; confirmLabel?: string; cancelLabel?: string; destructive?: boolean }) => Promise<boolean>;
  refreshData: () => Promise<unknown>;
}

/** Kontak kunjungan pelanggan di editor WO: pilih, tambah cepat, dan hapus/nonaktifkan. */
export default function useWorkOrderQuickContact({
  customerRefId, selectedCustomer, customerPeople, setFormData, showAccurateNotice, askAccurateConfirmation, refreshData,
}: Options) {
  const [showQuickContact, setShowQuickContact] = useState(false);
  const [quickContactSaving, setQuickContactSaving] = useState(false);
  const [quickContactDeletingId, setQuickContactDeletingId] = useState('');
  const [quickContact, setQuickContact] = useState<QuickContactForm>(EMPTY_QUICK_CONTACT);

  const selectedCustomerPeople = customerPeople.filter(person => person.customerId === customerRefId && person.isActive);
  const primaryContact = selectedCustomerPeople.find(person => person.id === selectedCustomer?.primaryContactId);

  const selectVisitContact = (personId: string) => {
    const person = selectedCustomerPeople.find(item => item.id === personId);
    setFormData(previous => ({ ...previous, ...visitContactPatch(person) }));
  };

  const cancelQuickContact = () => {
    setQuickContact(EMPTY_QUICK_CONTACT);
    setShowQuickContact(false);
  };

  const saveQuickContact = async () => {
    if (!customerRefId || !quickContact.name.trim()) return;
    setQuickContactSaving(true);
    const result = await api.create('customer-people', quickContactPayload(customerRefId, quickContact));
    setQuickContactSaving(false);
    if (!result.success || !result.data) {
      showAccurateNotice(result.message || 'Kontak gagal ditambahkan.');
      return;
    }
    const person = result.data;
    setFormData(previous => ({ ...previous, ...visitContactPatch(person) }));
    cancelQuickContact();
    await refreshData();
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
      result = await api.update('customer-people', person.id, deactivatedContactPayload(person));
    }
    setQuickContactDeletingId('');
    if (!result.success) {
      showAccurateNotice(result.message || 'Kontak gagal dihapus.');
      return;
    }
    setFormData(previous => clearRemovedContact(previous, person.id, selectedCustomer?.primaryContactId || ''));
    await refreshData();
  };

  return {
    selectedCustomerPeople, primaryContact, showQuickContact, setShowQuickContact, quickContact, setQuickContact,
    quickContactSaving, quickContactDeletingId, selectVisitContact, saveQuickContact, cancelQuickContact, deleteQuickContact,
  };
}
