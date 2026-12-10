import { AlertTriangle, CheckCircle2, CircleAlert, Copy, X } from 'lucide-react';
import Modal from '../../components/ui/Modal';

export type EntryGuidanceStep = {
  issue: string;
  label: string;
  complete: boolean;
};

type ProcessingIssuesDialogProps = {
  issues: string[];
  /** true bila semua masalah hanya data awal yang belum diisi; tampil sebagai arahan langkah. */
  guidanceOnly: boolean;
  guidanceSteps: EntryGuidanceStep[];
  guidanceMessage: string;
  onClose: () => void;
};

/** Daftar masalah pemrosesan WO, atau arahan melengkapi data awal. */
export default function ProcessingIssuesDialog({
  issues,
  guidanceOnly,
  guidanceSteps,
  guidanceMessage,
  onClose,
}: ProcessingIssuesDialogProps) {
  if (guidanceOnly) {
    return (
      <Modal
        title="Lengkapi Data Servis"
        onClose={onClose}
        layer="alert"
        size="lg"
        footer={(
          <div className="flex justify-end">
            <button type="button" autoFocus onClick={onClose} className="h-9 min-w-24 rounded border border-blue-500 bg-white px-5 text-sm font-semibold text-blue-700 hover:bg-blue-50">Tutup</button>
          </div>
        )}
      >
        <div className="grid gap-5 px-6 py-5 sm:grid-cols-[88px_minmax(0,1fr)]">
          <div className="flex items-start justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-50 text-amber-500"><AlertTriangle className="h-11 w-11 stroke-[2.25]" /></div>
          </div>
          <div>
            <p className="text-base font-medium text-slate-900">Sebelum melanjutkan, silakan lengkapi data berikut:</p>
            <ol className="relative mt-3 space-y-2 before:absolute before:bottom-4 before:left-4 before:top-4 before:border-l-2 before:border-dashed before:border-blue-200">
              {guidanceSteps.map((step, index) => (
                <li key={step.issue} className="relative flex items-center gap-3">
                  <span className={`relative z-10 grid h-8 w-8 flex-shrink-0 place-items-center rounded-full border text-sm font-bold ${step.complete ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : issues.includes(step.issue) ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-gray-200 bg-gray-50 text-gray-400'}`}>{step.complete ? <CheckCircle2 className="h-4 w-4" /> : index + 1}</span>
                  <span className={`text-base ${step.complete ? 'text-emerald-700' : 'text-slate-900'}`}>{step.label}</span>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex items-center gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-slate-900">
              <CircleAlert className="h-5 w-5 flex-shrink-0 text-amber-500" />
              <span>{guidanceMessage}</span>
            </div>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title="Terjadi Permasalahan pada Pemrosesan"
      onClose={onClose}
      layer="alert"
      size="lg"
      footer={(
        <div className="flex items-center justify-between">
          <button type="button" onClick={() => void navigator.clipboard.writeText(issues.map(issue => `• ${issue}`).join('\n'))} className="inline-flex items-center gap-2 rounded border border-blue-300 bg-white px-5 py-2.5 font-medium text-blue-700 hover:bg-blue-50"><Copy className="h-4 w-4" />Salin</button>
          <button type="button" autoFocus onClick={onClose} className="rounded bg-blue-700 px-7 py-2.5 font-semibold text-white hover:bg-blue-800">OK</button>
        </div>
      )}
    >
      <div className="grid gap-5 px-6 py-5 sm:grid-cols-[88px_minmax(0,1fr)]">
        <div className="flex items-start justify-center"><div className="flex h-16 w-16 items-center justify-center rounded-lg border-2 border-red-700 bg-red-500 text-white shadow"><X className="h-11 w-11 stroke-[4]" /></div></div>
        <div>
          <p className="text-lg text-gray-900">Silakan perbaiki permasalahan berikut ini:</p>
          <ul className="mt-2 list-disc space-y-1 pl-6 text-base text-red-700">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>
        </div>
      </div>
    </Modal>
  );
}
