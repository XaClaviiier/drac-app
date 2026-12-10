import type { Dispatch, SetStateAction } from 'react';
import { X } from 'lucide-react';
import type { Customer, CustomerPerson } from '../../types';
import type { WorkOrderEditorForm } from './workOrderEditorTypes';

export interface WorkOrderVisitContactsProps {
  formData: Pick<WorkOrderEditorForm, 'driverContactId'>;
  selectedCustomer: Pick<Customer, 'primaryContactId'> | null;
  primaryContact: Pick<CustomerPerson, 'name'> | undefined;
  selectedCustomerPeople: CustomerPerson[];
  selectVisitContact: (personId: string) => void;
  deleteQuickContact: (personId: string) => Promise<void>;
  quickContactDeletingId: string;
  showQuickContact: boolean;
  quickContact: { name: string; phone: string; description: string };
  setQuickContact: Dispatch<SetStateAction<{ name: string; phone: string; description: string }>>;
  cancelQuickContact: () => void;
  saveQuickContact: () => Promise<void>;
  quickContactSaving: boolean;
}

/** Pilihan kontak kunjungan pelanggan dan form kontak cepat di editor WO. */
export default function WorkOrderVisitContacts({
  formData, selectedCustomer, primaryContact, selectedCustomerPeople, selectVisitContact, deleteQuickContact, quickContactDeletingId, showQuickContact, quickContact, setQuickContact, cancelQuickContact, saveQuickContact, quickContactSaving,
}: WorkOrderVisitContactsProps) {
  return (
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
  );
}
