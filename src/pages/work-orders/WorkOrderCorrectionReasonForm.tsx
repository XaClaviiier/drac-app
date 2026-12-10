import type { Dispatch, SetStateAction } from 'react';

export interface WorkOrderCorrectionReasonFormProps {
  customerVehicleCorrectionReason: string;
  setCustomerVehicleCorrectionReason: Dispatch<SetStateAction<string>>;
  setCustomerVehicleCorrectionUnlocked: Dispatch<SetStateAction<boolean>>;
  setShowCustomerVehicleCorrectionForm: Dispatch<SetStateAction<boolean>>;
}

/** Form alasan sebelum koreksi pelanggan/kendaraan WO yang sudah teregister diaktifkan. */
export default function WorkOrderCorrectionReasonForm({
  customerVehicleCorrectionReason, setCustomerVehicleCorrectionReason, setCustomerVehicleCorrectionUnlocked, setShowCustomerVehicleCorrectionForm,
}: WorkOrderCorrectionReasonFormProps) {
  return (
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
  );
}
