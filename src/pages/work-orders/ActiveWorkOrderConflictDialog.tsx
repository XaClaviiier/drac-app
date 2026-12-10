import { AlertTriangle, X } from 'lucide-react';
import type { WorkOrder } from '../../types';

type ActiveWorkOrderConflictDialogProps = {
  conflict: WorkOrder;
  sameBranch: boolean;
  branchName: string;
  statusText: string;
  openActionLabel: string;
  onClose: () => void;
  onContinueHere: () => void;
  onOpen: () => void;
  notify: (message: string) => void;
};

/** Peringatan: satu mobil hanya boleh punya satu WO aktif. */
export default function ActiveWorkOrderConflictDialog({
  conflict,
  sameBranch,
  branchName,
  statusText,
  openActionLabel,
  onClose,
  onContinueHere,
  onOpen,
  notify,
}: ActiveWorkOrderConflictDialogProps) {
  const conflictSummary = [
    `Mobil ${conflict.plateNumber} sudah memiliki WO aktif`,
    `Nomor WO: ${conflict.woNumber}`,
    `Cabang: ${branchName}`,
    `Tanggal: ${conflict.date}`,
    `Status: ${statusText}`,
    `Total sementara: Rp ${conflict.total.toLocaleString('id-ID')}`,
  ].join('\n');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="active-wo-conflict-title">
      <div className="w-full max-w-[520px] overflow-hidden rounded-md bg-white shadow-2xl">
        <header className="flex h-10 items-center justify-between bg-[var(--app-dialog-header)] px-3 text-white">
          <div className="flex min-w-0 items-center gap-2">
            <AlertTriangle className="h-5 w-5 shrink-0 fill-white text-white" />
            <h3 id="active-wo-conflict-title" className="truncate text-sm font-medium">Mobil sudah memiliki WO aktif</h3>
          </div>
          <button type="button" onClick={onClose} className="grid h-8 w-8 shrink-0 place-items-center rounded hover:bg-white/10" aria-label="Tutup peringatan WO aktif"><X className="h-5 w-5" /></button>
        </header>

        <div className="px-3 pb-3 pt-4">
          <div className="grid gap-3 sm:grid-cols-[76px_minmax(0,1fr)] sm:items-start">
            <div className="relative mx-auto h-16 w-[70px]">
              <AlertTriangle className="h-16 w-[70px] fill-[#ff4d4f] stroke-[#0b3265] stroke-[1.5]" />
              <X className="pointer-events-none absolute left-1/2 top-[25px] h-7 w-7 -translate-x-1/2 stroke-[4] text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-base font-normal text-gray-900">
                Kendaraan <strong className="font-medium">{conflict.plateNumber}</strong> masih memiliki WO aktif:
              </p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm font-normal text-[#bd1230]">
                <li><strong className="font-mono font-medium">{conflict.woNumber}</strong> · {branchName}</li>
                <li>{conflict.date} · {statusText} · Rp {conflict.total.toLocaleString('id-ID')}</li>
              </ul>
              <p className="mt-2 text-xs font-normal leading-5 text-gray-600">
                Satu mobil hanya boleh memiliki satu WO aktif. Buka WO tersebut untuk melanjutkan pekerjaan
                {sameBranch ? '.' : ', atau lanjutkan di cabang ini untuk membuat WO baru dan menandai WO lama selesai.'}
              </p>
            </div>
          </div>

          <footer className="mt-3 flex flex-col-reverse gap-2 border-t border-gray-200 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={() => void navigator.clipboard.writeText(conflictSummary).catch(() => notify('Informasi WO gagal disalin.'))}
              className="h-10 rounded-sm border border-blue-300 bg-white px-4 text-sm font-normal text-blue-700 hover:bg-blue-50"
            >
              Salin
            </button>
            <div className="flex flex-col-reverse gap-1.5 sm:flex-row sm:justify-end">
              <button type="button" onClick={onClose} className="h-10 rounded-sm border border-gray-300 bg-white px-4 text-sm font-normal text-gray-700 hover:bg-gray-50">
                Batal
              </button>
              {!sameBranch && (
                <button type="button" onClick={onContinueHere} className="h-10 rounded-sm bg-cyan-600 px-4 text-sm font-medium text-white hover:bg-cyan-700">
                  Lanjutkan di Cabang Ini
                </button>
              )}
              <button type="button" onClick={onOpen} className="h-10 rounded-sm bg-[#1f4fa3] px-4 text-sm font-medium text-white hover:bg-blue-800">
                {openActionLabel}
              </button>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
