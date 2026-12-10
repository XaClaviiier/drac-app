import { useState } from 'react';

/** Koreksi pelanggan/kendaraan pada WO yang sudah teregister: form alasan dan status kunci. */
export default function useCustomerVehicleCorrection() {
  const [customerVehicleCorrectionUnlocked, setCustomerVehicleCorrectionUnlocked] = useState(false);
  const [showCustomerVehicleCorrectionForm, setShowCustomerVehicleCorrectionForm] = useState(false);
  const [customerVehicleCorrectionReason, setCustomerVehicleCorrectionReason] = useState('');

  /** Dipanggil saat editor ditutup: kunci kembali dan buang alasan. Form tetap seperti sebelumnya. */
  const resetCustomerVehicleCorrection = () => {
    setCustomerVehicleCorrectionUnlocked(false);
    setCustomerVehicleCorrectionReason('');
  };

  return {
    customerVehicleCorrectionUnlocked, setCustomerVehicleCorrectionUnlocked,
    showCustomerVehicleCorrectionForm, setShowCustomerVehicleCorrectionForm,
    customerVehicleCorrectionReason, setCustomerVehicleCorrectionReason,
    resetCustomerVehicleCorrection,
  };
}
