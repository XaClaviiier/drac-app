import { CalendarClock, LockKeyhole } from 'lucide-react';
import { backdateLockAction } from '../lib/backdateLock';

type BackdateLockButtonProps = {
  unlocked: boolean;
  canBackdate: boolean;
  /** Yang dibuka, mis. "tanggal" atau "tanggal dan waktu". */
  subject: string;
  /** Nama dokumen di label kunci, mis. "WO" atau "faktur". */
  documentLabel: string;
  /** Tooltip saat terbuka: menjelaskan ke mana tanggal kembali bila dikunci. */
  lockHint: string;
  size?: 'md' | 'lg';
  onUnlock: () => void;
  onLock: () => void;
  onDenied: () => void;
};

/** Tombol buka/kunci tanggal mundur yang sama untuk WO dan Faktur. */
export default function BackdateLockButton({
  unlocked, canBackdate, subject, documentLabel, lockHint, size = 'md', onUnlock, onLock, onDenied,
}: BackdateLockButtonProps) {
  const dimension = size === 'lg' ? 'h-[42px] w-[42px]' : 'h-10 w-10';
  const handleClick = () => {
    const action = backdateLockAction({ unlocked, canBackdate });
    if (action === 'deny') onDenied();
    else if (action === 'lock') onLock();
    else onUnlock();
  };
  return (
    <button
      type="button"
      onClick={handleClick}
      className={`inline-flex ${dimension} shrink-0 items-center justify-center rounded-lg border transition-colors ${unlocked ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-300 bg-white text-blue-600 hover:bg-blue-50'}`}
      title={unlocked ? lockHint : `Buka ${subject} mundur`}
      aria-label={unlocked ? `Kunci ${subject} ${documentLabel}` : `Buka ${subject} mundur`}
      aria-pressed={unlocked}
    >
      {unlocked ? <LockKeyhole className="h-4 w-4" aria-hidden="true" /> : <CalendarClock className="h-4 w-4" aria-hidden="true" />}
    </button>
  );
}
