import type { Dispatch, SetStateAction } from 'react';
import { CalendarClock, Car, LockKeyhole, Plus, User } from 'lucide-react';
import CustomerPicker from '../../components/CustomerPicker';
import IndonesianDateInput from '../../components/IndonesianDateInput';
import VehiclePicker from '../../components/VehiclePicker';
import { localDateKey } from '../../lib/date';
import { localTimeKey } from '../../lib/format';
import type { Customer, Permission, Vehicle, WorkOrder } from '../../types';
import type { WorkOrderEditorForm } from './workOrderEditorTypes';
import { formatPlateNumber } from './workOrderListParts';

export interface WorkOrderPartyFieldsProps {
  editingWO: WorkOrder | null;
  formData: WorkOrderEditorForm;
  setFormData: Dispatch<SetStateAction<WorkOrderEditorForm>>;
  customerVehicleLocked: boolean;
  selectedCustomer: Customer | null;
  customerPhoneForWO: (wo: WorkOrder) => string;
  handleCustomerSelect: (customerRefId: string) => void;
  handleVehicleSelect: (vehicleId: string) => void;
  handleNewCustomerCreated: (customer: Customer) => void;
  handleNewVehicleCreated: (vehicle: Vehicle) => void;
  showQuickContact: boolean;
  setShowQuickContact: Dispatch<SetStateAction<boolean>>;
  woDateUnlocked: boolean;
  setWoDateUnlocked: Dispatch<SetStateAction<boolean>>;
  hasPermission: (perm: Permission) => boolean;
  showAccurateNotice: (message: string, title?: string) => void;
}

/** Field pelanggan, kendaraan, serta tanggal dan waktu desktop di baris utama editor WO. Dikembalikan sebagai fragment agar tetap menjadi anak langsung grid. */
export default function WorkOrderPartyFields({
  editingWO, formData, setFormData, customerVehicleLocked, selectedCustomer, customerPhoneForWO, handleCustomerSelect, handleVehicleSelect, handleNewCustomerCreated, handleNewVehicleCreated, showQuickContact, setShowQuickContact, woDateUnlocked, setWoDateUnlocked, hasPermission, showAccurateNotice,
}: WorkOrderPartyFieldsProps) {
  return (
    <>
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
    </>
  );
}
