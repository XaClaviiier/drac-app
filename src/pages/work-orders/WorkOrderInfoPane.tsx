import type { Dispatch, SetStateAction } from 'react';
import { Clock3, GitBranch, LockKeyhole, Plus, RefreshCw, X } from 'lucide-react';
import { formatAuditTime } from '../../lib/format';
import { workOrderDocumentStatus } from '../../lib/workOrderStatus';
import type { Branch, User, WorkOrder } from '../../types';
import { handleActionMenuBlur, handleActionMenuKeyDown, handleActionMenuToggle } from './actionMenu';
import type { WorkOrderEditorForm } from './workOrderEditorTypes';
import { renderWorkOrderEventTitle, type WorkOrderTimelineEvent } from './workOrderEventTitle';

export interface WorkOrderInfoPaneProps {
  editingWO: WorkOrder | null;
  data: { branches: Pick<Branch, 'id' | 'name'>[] };
  infoBranchId: string;
  formData: WorkOrderEditorForm;
  setFormData: Dispatch<SetStateAction<WorkOrderEditorForm>>;
  eligibleTechnicians: Pick<User, 'id' | 'name' | 'roleName'>[];
  assignedAssistantTechnicians: { id: string; name: string }[];
  infoPanelLocked: boolean;
  infoPanelInvoiceLocked: boolean;
  infoMobilePane: 'notes' | 'timeline';
  setInfoMobilePane: Dispatch<SetStateAction<'notes' | 'timeline'>>;
  financialTimelineLoading: boolean;
  workNoteEntries: { id: string; at: string; author: string; text: string }[];
  workNoteDraft: string;
  setWorkNoteDraft: Dispatch<SetStateAction<string>>;
  workNoteError: string;
  setWorkNoteError: Dispatch<SetStateAction<string>>;
  workNoteModalOpen: boolean;
  setWorkNoteModalOpen: Dispatch<SetStateAction<boolean>>;
  isAddingWorkNote: boolean;
  addWorkNote: () => Promise<void>;
  workOrderAuditTimeline: (wo: WorkOrder) => WorkOrderTimelineEvent[];
}

/** Tab Info lainnya editor WO: teknisi, pengukuran, catatan teknisi, dan timeline audit. */
export default function WorkOrderInfoPane({
  editingWO, data, infoBranchId, formData, setFormData, eligibleTechnicians, assignedAssistantTechnicians, infoPanelLocked, infoPanelInvoiceLocked, infoMobilePane, setInfoMobilePane, financialTimelineLoading, workNoteEntries, workNoteDraft, setWorkNoteDraft, workNoteError, setWorkNoteError, workNoteModalOpen, setWorkNoteModalOpen, isAddingWorkNote, addWorkNote, workOrderAuditTimeline,
}: WorkOrderInfoPaneProps) {
  return (
    <div data-wo-info-panel className="grid items-start gap-3 p-3 text-sm lg:grid-cols-[minmax(0,1.2fr)_minmax(360px,.8fr)] lg:p-4">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 lg:col-span-2">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Order Kerja</p>
          <p className="truncate font-mono text-sm font-bold text-slate-900">{editingWO?.woNumber || 'Nomor dibuat saat Register'}</p>
        </div>
        <div className="hidden h-8 w-px bg-slate-200 sm:block" />
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Cabang</p>
          <p className="truncate font-semibold text-slate-700">{data.branches.find(branch => branch.id === infoBranchId)?.name || '-'}</p>
        </div>
        <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[10px] font-bold uppercase text-blue-700">{editingWO ? (workOrderDocumentStatus(editingWO)) : 'Draft'}</span>
        <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-600">{(formData.technicianId ? 1 : 0) + formData.assistantTechnicianIds.length} teknisi</span>
        {infoPanelLocked && <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-700"><LockKeyhole className="h-3 w-3" />{infoPanelInvoiceLocked ? 'Terkunci setelah faktur' : 'Mode lihat'}</span>}
      </header>
    
      <div className="grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-50 p-1 lg:hidden">
        <button type="button" onClick={() => setInfoMobilePane('notes')} aria-pressed={infoMobilePane === 'notes'} className={`h-11 rounded-md text-xs font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 ${infoMobilePane === 'notes' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500'}`}>Catatan</button>
        <button type="button" onClick={() => setInfoMobilePane('timeline')} aria-pressed={infoMobilePane === 'timeline'} className={`h-11 rounded-md text-xs font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 ${infoMobilePane === 'timeline' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500'}`}>Riwayat</button>
      </div>
    
      <div className={`min-w-0 space-y-2 ${infoMobilePane === 'timeline' ? 'hidden lg:block' : ''}`}>
        <section data-wo-technician-panel className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="order-1 block min-w-0">
              <span className="mb-1 block font-semibold text-slate-700">Teknisi <span className="text-red-500">*</span></span>
              <select disabled={infoPanelLocked} value={formData.technicianId} onChange={(event) => {
                const technician = eligibleTechnicians.find(user => user.id === event.target.value);
                setFormData(previous => {
                  const nextAssistantIds = previous.assistantTechnicianIds.filter(id => id !== event.target.value);
                  return {
                    ...previous,
                    technicianId: event.target.value,
                    technicianName: technician?.name || '',
                    assistantTechnicianIds: nextAssistantIds,
                    assistantTechnicianNames: nextAssistantIds.map(id => eligibleTechnicians.find(user => user.id === id)?.name || previous.assistantTechnicianNames[previous.assistantTechnicianIds.indexOf(id)] || id),
                  };
                });
              }} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 sm:h-10">
                <option value="">Pilih teknisi</option>
                {formData.technicianId && !eligibleTechnicians.some(user => user.id === formData.technicianId) && <option value={formData.technicianId}>{formData.technicianName || formData.technicianId} · Penugasan lama</option>}
                {eligibleTechnicians.map(user => <option key={user.id} value={user.id}>{user.name} · {user.roleName}</option>)}
              </select>
            </label>
            <div className="order-2 min-w-0">
              <span className="mb-1 block font-semibold text-slate-700">Teknisi 2</span>
              <div className="min-w-0">
                <details data-wo-action-menu onToggle={handleActionMenuToggle} onBlur={handleActionMenuBlur} onKeyDown={handleActionMenuKeyDown} className={`relative ${infoPanelLocked ? 'pointer-events-none' : ''}`}>
                  <summary aria-disabled={infoPanelLocked} tabIndex={infoPanelLocked ? -1 : 0} className={`flex h-11 cursor-pointer list-none items-center justify-between rounded-lg border border-slate-300 bg-white px-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:h-10 ${infoPanelLocked ? 'cursor-not-allowed bg-slate-100 text-slate-500' : ''}`}>
                    <span className={`truncate ${assignedAssistantTechnicians.length ? 'text-slate-800' : 'text-slate-400'}`}>{assignedAssistantTechnicians.length === 0 ? 'Pilih teknisi kedua' : assignedAssistantTechnicians.length === 1 ? assignedAssistantTechnicians[0].name : `${assignedAssistantTechnicians.length} teknisi dipilih`}</span>
                    <span className="ml-2 text-xs text-slate-500">▼</span>
                  </summary>
                  <div className="absolute left-0 right-0 z-40 mt-1 max-h-52 overflow-y-auto rounded-lg border border-slate-300 bg-white py-1 shadow-xl">
                    {eligibleTechnicians.filter(user => user.id !== formData.technicianId).map(user => {
                      const checked = formData.assistantTechnicianIds.includes(user.id);
                      return <label key={user.id} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-blue-50">
                        <input type="checkbox" checked={checked} onChange={() => setFormData(previous => {
                          const nextIds = checked ? previous.assistantTechnicianIds.filter(id => id !== user.id) : [...previous.assistantTechnicianIds, user.id];
                          return { ...previous, assistantTechnicianIds: nextIds, assistantTechnicianNames: nextIds.map(id => eligibleTechnicians.find(candidate => candidate.id === id)?.name || previous.assistantTechnicianNames[previous.assistantTechnicianIds.indexOf(id)] || id) };
                        })} />
                        <span className="truncate">{user.name}</span>
                      </label>;
                    })}
                    {eligibleTechnicians.filter(user => user.id !== formData.technicianId).length === 0 && <p className="px-3 py-2 text-xs text-slate-400">Tidak ada teknisi kedua lain di cabang ini.</p>}
                  </div>
                </details>
                {assignedAssistantTechnicians.length > 1 && <div className="mt-2 flex flex-wrap gap-1.5">{assignedAssistantTechnicians.map(technician => <span key={technician.id} className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700"><span className="truncate">{technician.name}</span>{!infoPanelLocked && <button type="button" onClick={() => setFormData(previous => {
                  const nextIds = previous.assistantTechnicianIds.filter(id => id !== technician.id);
                  return { ...previous, assistantTechnicianIds: nextIds, assistantTechnicianNames: nextIds.map(id => eligibleTechnicians.find(user => user.id === id)?.name || previous.assistantTechnicianNames[previous.assistantTechnicianIds.indexOf(id)] || id) };
                })} className="grid h-4 w-4 flex-none place-items-center rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={`Hapus ${technician.name}`}><X className="h-3 w-3" /></button>}</span>)}</div>}
              </div>
            </div>
          </div>
        </section>
    
        <section data-wo-work-notes className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="space-y-2">
            <div className="rounded-lg border border-cyan-100 bg-cyan-50/40 p-2" data-wo-measurements>
              <div className="grid items-stretch gap-2 sm:grid-cols-[minmax(0,1fr)_240px]">
                <div className="space-y-2">
                {([
                  { label: 'Sebelum', values: { lp: formData.diagnosisLp, hp: formData.diagnosisHp, temperature: formData.diagnosisTemperature }, keys: { lp: 'diagnosisLp', hp: 'diagnosisHp', temperature: 'diagnosisTemperature' } },
                  { label: 'Setelah', values: { lp: formData.finalLp, hp: formData.finalHp, temperature: formData.finalTemperature }, keys: { lp: 'finalLp', hp: 'finalHp', temperature: 'finalTemperature' } },
                ] as const).map(group => <div key={group.label} className="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2 rounded-lg border border-cyan-100 bg-white p-2"><span className="px-1 text-xs font-semibold text-slate-700">{group.label}</span><div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                  {([{ key: 'lp', label: 'LP (PSI)' }, { key: 'hp', label: 'HP (PSI)' }, { key: 'temperature', label: 'Suhu (°C)' }] as const).map(field => <label key={field.key} className="flex min-w-0 items-center gap-1.5 text-[10px] font-medium text-slate-500"><span className="whitespace-nowrap">{field.label}</span><input type="number" step="0.1" inputMode="decimal" disabled={infoPanelLocked} value={group.values[field.key] ?? ''} onChange={event => setFormData(previous => ({ ...previous, [group.keys[field.key]]: event.target.value === '' ? undefined : Number(event.target.value) }))} placeholder="—" className={`h-9 min-w-0 flex-none rounded-md border border-slate-300 px-2 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100 ${field.key === 'hp' ? 'w-16 sm:w-20' : 'w-14 sm:w-16'}`} /></label>)}
                </div></div>)}
                </div>
                <div className="flex min-h-12 items-center rounded-lg border border-slate-200 bg-white p-2.5">
                  <label className="w-full text-xs font-semibold text-slate-700">Estimasi Lama Pekerjaan <span className="text-red-500">*</span><span className="mt-1 flex items-center gap-2"><input type="number" min={0.25} max={24} step={0.25} disabled={infoPanelLocked || formData.status === 'Proses'} value={formData.estimatedDurationMinutes === undefined ? '' : formData.estimatedDurationMinutes / 60} onChange={event => setFormData(previous => ({ ...previous, estimatedDurationMinutes: event.target.value === '' ? undefined : Math.round(Number(event.target.value) * 60) }))} placeholder="2" className="h-9 min-w-0 w-32 rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500" /><span className="font-medium text-slate-500">Jam</span></span></label>
                </div>
              </div>
            </div>
            <div className="space-y-2" data-wo-progress-notes>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {!infoPanelLocked && <button type="button" onClick={() => { setWorkNoteError(''); setWorkNoteModalOpen(true); }} className="inline-flex h-8 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"><Plus className="h-3.5 w-3.5" />Catatan</button>}
                <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-medium text-slate-600">{workNoteEntries.length} catatan</span>
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[420px] text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr><th className="w-36 px-3 py-2 font-semibold">Waktu · Teknisi</th><th className="px-3 py-2 font-semibold">Analisa / Catatan</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {workNoteEntries.map(entry => <tr key={entry.id} className="align-top"><td className="px-3 py-2 text-slate-500"><span className="block font-medium text-slate-700">{entry.author}</span>{formatAuditTime(entry.at)}</td><td className="whitespace-pre-wrap px-3 py-2 leading-5 text-slate-700">{entry.text}</td></tr>)}
                    {!workNoteEntries.length && <tr><td colSpan={2} className="px-3 py-5 text-center text-slate-400">Belum ada catatan teknisi.</td></tr>}
                  </tbody>
                </table>
              </div>
              {workNoteError && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-700">{workNoteError}</p>}
              {workNoteModalOpen && <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/40 p-4" onMouseDown={event => { if (event.target === event.currentTarget && !isAddingWorkNote) setWorkNoteModalOpen(false); }}><section role="dialog" aria-modal="true" aria-labelledby="wo-note-modal-title" className="w-full max-w-lg rounded-xl bg-white p-4 shadow-2xl sm:p-5"><div className="mb-3 flex items-center justify-between"><h3 id="wo-note-modal-title" className="text-base font-bold text-slate-900">Tambah Catatan</h3><button type="button" onClick={() => setWorkNoteModalOpen(false)} disabled={isAddingWorkNote} className="grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-50" aria-label="Tutup"><X className="h-4 w-4" /></button></div><label className="block text-xs font-semibold text-slate-700">Analisa / Catatan<textarea autoFocus value={workNoteDraft} onChange={event => setWorkNoteDraft(event.target.value)} rows={5} maxLength={5000} placeholder="Tulis hasil pemeriksaan atau perkembangan pekerjaan..." className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" /></label><div className="mt-1 text-right text-[10px] text-slate-400">{workNoteDraft.length}/5000</div>{workNoteError && <p role="alert" className="mt-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-700">{workNoteError}</p>}<div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => { setWorkNoteModalOpen(false); setWorkNoteError(''); }} disabled={isAddingWorkNote} className="h-9 rounded-md border border-slate-300 px-3 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50">Batal</button><button type="button" onClick={() => void addWorkNote()} disabled={!workNoteDraft.trim() || isAddingWorkNote} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-700 px-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300">{isAddingWorkNote ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{isAddingWorkNote ? 'Menyimpan...' : 'Tambah'}</button></div></section></div>}
            </div>
          </div>
        </section>
      </div>
    
      <section data-wo-audit-panel className={`min-h-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4 lg:sticky lg:top-2 ${infoMobilePane === 'notes' ? 'hidden lg:block' : ''}`}>
        <div className="mb-3 flex items-center gap-2 border-b border-slate-200 pb-2.5">
          <span className="grid h-8 w-8 flex-none place-items-center rounded-lg bg-blue-50 text-blue-700"><Clock3 className="h-4 w-4" /></span>
          <div><h4 className="font-bold text-slate-900">Timeline WO</h4><p className="text-xs text-slate-500">Riwayat status, operasional, faktur, dan pembayaran.</p></div>
          {financialTimelineLoading && <span className="ml-auto text-xs text-slate-400">Memuat…</span>}
        </div>
        {!editingWO ? <div className="flex min-h-[220px] items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-8 text-center text-sm text-slate-500">Timeline tersedia setelah WO diregister.</div> : (() => {
          const timelineEvents = workOrderAuditTimeline(editingWO);
          const latestEvent = timelineEvents[timelineEvents.length - 1];
          return <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500"><strong className="text-slate-700">{timelineEvents.length} aktivitas</strong><span>Terakhir {latestEvent ? formatAuditTime(latestEvent.at) : '-'}</span></div>
            <div className="max-h-[560px] space-y-2 overflow-y-auto pr-1">
              {timelineEvents.map((event, index) => <div key={`${event.at}-${event.title}-${index}`} className="relative pl-6">
                {index < timelineEvents.length - 1 && <span className="absolute bottom-[-10px] left-[5px] top-4 w-px bg-slate-200" />}
                <span className={`absolute left-0 top-3 h-2.5 w-2.5 rounded-full ring-4 ring-white ${event.tone}`} />
                <article className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 hover:border-slate-300">
                  <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-start gap-1.5">{event.linkedWoId && <GitBranch className="mt-0.5 h-3.5 w-3.5 flex-none text-violet-600" />}<p className="font-bold text-slate-900">{renderWorkOrderEventTitle(event)}</p></div><time className="flex-none whitespace-nowrap text-[10px] text-slate-400">{formatAuditTime(event.at)}</time></div>
                  <p className="mt-0.5 text-xs leading-5 text-slate-600">{event.description}</p>
                </article>
              </div>)}
            </div>
          </>;
        })()}
      </section>
    </div>
  );
}
