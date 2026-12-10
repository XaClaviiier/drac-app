import type { Dispatch, SetStateAction } from 'react';
import { LockKeyhole, Undo2 } from 'lucide-react';
import IndonesianDateInput from '../../components/IndonesianDateInput';
import { localDateKey } from '../../lib/date';
import { localTimeKey } from '../../lib/format';
import type { Permission } from '../../types';
import type { WorkOrderEditorForm } from './workOrderEditorTypes';

export interface WorkOrderMobileDateTimeProps {
  formData: WorkOrderEditorForm;
  setFormData: Dispatch<SetStateAction<WorkOrderEditorForm>>;
  woDateUnlocked: boolean;
  setWoDateUnlocked: Dispatch<SetStateAction<boolean>>;
  hasPermission: (perm: Permission) => boolean;
  showAccurateNotice: (message: string, title?: string) => void;
}

/** Tanggal dan waktu WO versi HP beserta tombol buka/kunci tanggal mundur. */
export default function WorkOrderMobileDateTime({
  formData, setFormData, woDateUnlocked, setWoDateUnlocked, hasPermission, showAccurateNotice,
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
  );
}
