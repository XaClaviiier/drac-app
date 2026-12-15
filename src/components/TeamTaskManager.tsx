import { useState } from 'react';
import { ArrowUp, MapPin, X } from 'lucide-react';
import useAccurateDialogs from '../hooks/useAccurateDialogs';
import { readPosition, type TeamBoardData, type TeamTask } from '../lib/teamBoard';

const days = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const field = 'h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';
type TaskForm = Omit<TeamTask, 'id'> & { id: string };
const emptyForm: TaskForm = { id: '', title: '', scope: 'branch', branchId: null, weekdays: [1, 2, 3, 4, 5, 6], assigneeIds: null, isActive: true };

type Props = {
  board: TeamBoardData; busy: boolean; error: string;
  send: (body: Record<string, unknown>) => Promise<boolean>;
  onClose: () => void;
};

export default function TeamTaskManager({ board, busy, error, send, onClose }: Props) {
  const [draft, setDraft] = useState<TaskForm | null>(null);
  const [locationError, setLocationError] = useState('');
  const { askAccurateConfirmation, accurateDialogs } = useAccurateDialogs();
  const people = [...new Map(board.branches
    .filter(branch => !draft?.branchId || branch.id === draft.branchId)
    .flatMap(branch => branch.members).map(member => [member.id, member])).values()];
  const toggle = <T,>(list: T[], value: T) => list.includes(value) ? list.filter(row => row !== value) : [...list, value];
  const branchName = (id: string | null) => board.branches.find(row => row.id === id)?.name.replace(/^CABANG\s+/i, '') || 'Semua cabang';

  const saveLocation = async (branchId: string, radius: number) => {
    setLocationError('');
    try { await send({ type: 'location', branchId, radius, ...await readPosition() }); }
    catch (reason) { setLocationError(reason instanceof Error ? reason.message : 'Lokasi belum terbaca.'); }
  };

  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4">
    {accurateDialogs}
    <div role="dialog" aria-modal="true" aria-label="Atur tugas tim" className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-xl bg-white shadow-2xl sm:rounded-xl">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2">
        <h3 className="text-base font-bold text-slate-900">{draft ? (draft.id ? 'Ubah tugas' : 'Tugas baru') : 'Atur tugas tim'}</h3>
        <button type="button" onClick={draft ? () => setDraft(null) : onClose} aria-label="Tutup" className="flex h-10 w-10 items-center justify-center text-slate-500"><X className="h-5 w-5" /></button>
      </div>
      {(error || locationError) && <p role="alert" className="bg-amber-50 px-4 py-2 text-sm text-amber-900">{locationError || error}</p>}
      {draft ? <form className="space-y-3 overflow-y-auto p-4" onSubmit={async event => {
        event.preventDefault();
        if (await send({ type: 'task-save', ...draft })) setDraft(null);
      }}>
        <label className="block text-sm font-medium text-slate-700">Nama tugas<input autoFocus required maxLength={120} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} placeholder="Contoh: Foto Freon" className={`${field} mt-1`} /></label>
        <label className="block text-sm font-medium text-slate-700">Jenis<select value={draft.scope} onChange={event => setDraft({ ...draft, scope: event.target.value as TeamTask['scope'], assigneeIds: null })} className={`${field} mt-1`}>
          <option value="branch">Tugas cabang (cukup satu orang)</option><option value="user">Tugas orang (masing-masing)</option></select></label>
        <label className="block text-sm font-medium text-slate-700">Cabang<select value={draft.branchId || ''} onChange={event => setDraft({ ...draft, branchId: event.target.value || null, assigneeIds: null })} className={`${field} mt-1`}>
          <option value="">Semua cabang</option>{board.branches.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <fieldset><legend className="text-sm font-medium text-slate-700">Hari</legend><div className="mt-1 grid grid-cols-7 gap-1">{days.map((label, index) => <button key={label} type="button" aria-pressed={draft.weekdays.includes(index + 1)} onClick={() => setDraft({ ...draft, weekdays: toggle(draft.weekdays, index + 1) })} className={`h-11 rounded-lg border text-xs font-semibold ${draft.weekdays.includes(index + 1) ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-600'}`}>{label}</button>)}</div></fieldset>
        {draft.scope === 'user' && <fieldset><legend className="text-sm font-medium text-slate-700">Untuk</legend>
          <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={draft.assigneeIds === null} onChange={event => setDraft({ ...draft, assigneeIds: event.target.checked ? null : [] })} />Semua teknisi</label>
          {draft.assigneeIds !== null && people.map(person => <label key={person.id} className="flex min-h-10 items-center gap-2 pl-6 text-sm"><input type="checkbox" checked={draft.assigneeIds!.includes(person.id)} onChange={() => setDraft({ ...draft, assigneeIds: toggle(draft.assigneeIds!, person.id) })} />{person.name}</label>)}
        </fieldset>}
        <label className="flex min-h-10 items-center gap-2 text-sm font-medium text-slate-700"><input type="checkbox" checked={draft.isActive} onChange={event => setDraft({ ...draft, isActive: event.target.checked })} />Aktif</label>
        <button type="submit" disabled={busy} className="h-11 w-full rounded-lg bg-blue-600 text-sm font-semibold text-white disabled:opacity-50">Simpan</button>
      </form> : <div className="space-y-4 overflow-y-auto p-4">
        <ul className="divide-y divide-slate-100">{board.allTasks.map((task, index) => <li key={task.id} className="flex items-center gap-2">
          <button type="button" onClick={() => setDraft({ ...task })} className="min-h-12 min-w-0 flex-1 py-2 text-left">
            <span className={`block break-words text-sm font-medium ${task.isActive ? 'text-slate-900' : 'text-slate-400 line-through'}`}>{task.title}</span>
            <span className="block text-xs text-slate-500">{task.scope === 'user' ? 'Tugas orang' : 'Tugas cabang'} · {branchName(task.branchId)} · {task.weekdays.length === 7 ? 'Setiap hari' : task.weekdays.map(day => days[day - 1]).join(' ')}</span>
          </button>
          {index > 0 && <button type="button" disabled={busy} onClick={() => void send({ type: 'task-up', id: task.id })} aria-label={`Naikkan ${task.title}`} className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 text-slate-600"><ArrowUp className="h-4 w-4" /></button>}
        </li>)}</ul>
        {!board.allTasks.length && <p className="text-sm text-slate-500">Belum ada tugas.</p>}
        <button type="button" onClick={() => setDraft(emptyForm)} className="h-11 w-full rounded-lg bg-blue-600 text-sm font-semibold text-white">Tambah tugas</button>
        <div className="border-t border-slate-200 pt-3">
          <h4 className="text-sm font-bold text-slate-900">Lokasi absen</h4>
          <p className="mt-1 text-xs text-slate-500">Tekan saat Anda berada di cabang tersebut. Absen hanya diterima dalam radius 150 meter.</p>
          {board.branches.map(branch => <div key={branch.id} className="mt-2 flex items-center justify-between gap-3">
            <span className="text-sm text-slate-800">{branch.name}<span className="block text-xs text-slate-500">{branch.radius === null ? 'Belum diatur' : `Radius ${branch.radius} m`}</span></span>
            <button type="button" disabled={busy} onClick={async () => { if (await askAccurateConfirmation({ title: 'Lokasi absen', message: `Jadikan posisi Anda sekarang sebagai lokasi ${branch.name}?` })) void saveLocation(branch.id, branch.radius || 150); }} className="flex h-10 shrink-0 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700"><MapPin className="h-4 w-4" />Pakai lokasi saya</button>
          </div>)}
          <p className="mt-2 text-xs text-slate-500">Pilih “Semua Cabang” di atas untuk mengatur cabang lain.</p>
        </div>
      </div>}
    </div>
  </div>;
}
