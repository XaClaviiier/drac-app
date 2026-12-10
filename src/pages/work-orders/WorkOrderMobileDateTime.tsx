import type { Dispatch, SetStateAction } from 'react';
import BackdateLockButton from '../../components/BackdateLockButton';
import IndonesianDateInput from '../../components/IndonesianDateInput';
import { localDateKey } from '../../lib/date';
import type { Permission } from '../../types';
import type { WorkOrderEditorForm } from './workOrderEditorTypes';

export interface WorkOrderMobileDateTimeProps {
  formData: WorkOrderEditorForm;
  setFormData: Dispatch<SetStateAction<WorkOrderEditorForm>>;
  woDateUnlocked: boolean;
  setWoDateUnlocked: Dispatch<SetStateAction<boolean>>;
  /** Kunci lagi: tanggal/waktu kembali ke nilai tersimpan (WO lama) atau sekarang (WO baru). */
  lockWoDate: () => void;
  woDateLockHint: string;
  hasPermission: (perm: Permission) => boolean;
  showAccurateNotice: (message: string, title?: string) => void;
}

/** Tanggal dan waktu WO versi HP beserta tombol buka/kunci tanggal mundur. */
export default function WorkOrderMobileDateTime({
  formData, setFormData, woDateUnlocked, setWoDateUnlocked, lockWoDate, woDateLockHint, hasPermission, showAccurateNotice,
}: WorkOrderMobileDateTimeProps) {
  return (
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
        <BackdateLockButton
          unlocked={woDateUnlocked}
          canBackdate={hasPermission('wo:backdate')}
          subject="tanggal dan waktu"
          documentLabel="WO"
          lockHint={woDateLockHint}
          onUnlock={() => setWoDateUnlocked(true)}
          onLock={lockWoDate}
          onDenied={() => showAccurateNotice('Anda tidak memiliki hak Ubah Tanggal/Waktu WO.')}
        />
        </div>
      </div>
    </div>
  );
}
