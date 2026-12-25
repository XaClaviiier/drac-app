import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, LogIn, LogOut, Settings2 } from 'lucide-react';
import { api } from '../lib/apiClient';
import { readPosition, taskAssignees, type TeamBoardData, type TeamBranch } from '../lib/teamBoard';
import useAccurateDialogs from '../hooks/useAccurateDialogs';
import TeamTaskManager from './TeamTaskManager';

const card = 'rounded-xl border border-slate-200 bg-white p-4 shadow-sm';

export default function TeamBoard({ branchId }: { branchId: string }) {
  const [board, setBoard] = useState<TeamBoardData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [managing, setManaging] = useState(false);
  const requestId = useRef(0);
  const { askAccurateConfirmation, accurateDialogs } = useAccurateDialogs();

  const load = useCallback(async () => {
    const id = ++requestId.current;
    const response = await api.get<TeamBoardData>(`team-board?branchId=${encodeURIComponent(branchId)}`);
    if (id !== requestId.current) return;
    if (response.success && response.data?.branches) { setBoard(response.data); setError(''); }
    else setError(response.message || 'Absen dan tugas belum bisa dimuat.');
  }, [branchId]);

  useEffect(() => {
    void load();
    window.addEventListener('focus', load);
    return () => { requestId.current += 1; window.removeEventListener('focus', load); };
  }, [load]);

  const send = async (body: Record<string, unknown>) => {
    setBusy(true); setError('');
    const response = await api.create('team-board', body);
    await load();
    if (!response.success) setError(response.message || 'Gagal disimpan.');
    setBusy(false);
    return Boolean(response.success);
  };

  const attend = async (branch: TeamBranch, type: 'check-in' | 'check-out') => {
    if (type === 'check-out' && !await askAccurateConfirmation({ title: 'Selesai bekerja', message: 'Catat jam pulang sekarang?', confirmLabel: 'Selesai' })) return;
    setBusy(true); setError('');
    try {
      const position = branch.radius === null ? {} : await readPosition();
      await send({ type, branchId: branch.id, ...position });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Lokasi belum terbaca.');
      setBusy(false);
    }
  };

  if (!board) return <section className={card} aria-label="Absen dan tugas">
    <p role="status" className="text-sm text-slate-500">{error || 'Memuat absen dan tugas…'}</p>
    {error && <button type="button" onClick={() => void load()} className="mt-2 h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 sm:h-10">Coba lagi</button>}
  </section>;

  const me = board.userId;
  return <section className="space-y-3" aria-label="Absen dan tugas">
    {accurateDialogs}
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-base font-bold text-slate-900">Tim hari ini</h2>
      {board.canManage && <button type="button" onClick={() => setManaging(true)} className="flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700"><Settings2 className="h-4 w-4" />Atur tugas</button>}
    </div>
    {error && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{error}</p>}
    <div className={`grid gap-3 ${board.branches.length > 1 ? 'lg:grid-cols-3' : ''}`}>{board.branches.map(branch => {
      const member = branch.members.some(row => row.id === me);
      const mine = branch.attendance.find(row => row.userId === me);
      const presentIds = new Set(branch.attendance.filter(row => row.status === 'Hadir' && row.checkIn).map(row => row.userId));
      const absent = branch.members.filter(row => row.isTechnician && !branch.attendance.some(entry => entry.userId === row.id));
      const myTasks = branch.tasks.filter(task => task.scope === 'user' && taskAssignees(task, branch.members).some(row => row.id === me));
      const branchTasks = branch.tasks.filter(task => task.scope === 'branch');
      const personTasks = board.canManage ? branch.tasks.filter(task => task.scope === 'user') : [];

      const checkRow = (task: TeamBranch['tasks'][number], ownOnly: boolean) => {
        const check = task.checks.find(row => !ownOnly || row.userId === me);
        const canUndo = !check || check.userId === me || board.canManage;
        return <li key={task.id}><button type="button" role="checkbox" aria-checked={Boolean(check)} disabled={busy || !canUndo}
          onClick={() => void send({ type: 'task-check', taskId: task.id, branchId: branch.id, done: !check })}
          className="flex min-h-12 w-full items-center gap-3 py-2 text-left disabled:cursor-default">
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border ${check ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-400 bg-white'}`}>{check && <Check className="h-4 w-4" />}</span>
          <span className="min-w-0"><span className={`block break-words text-sm font-medium ${check ? 'text-slate-500' : 'text-slate-900'}`}>{task.title}</span>
            {check && <span className="block text-xs text-slate-500">{check.userName} · {check.time}</span>}</span>
        </button></li>;
      };
      const list = (title: string, tasks: TeamBranch['tasks'], ownOnly: boolean) => tasks.length > 0 && <div className="mt-3 border-t border-slate-100 pt-3">
        <h4 className="flex justify-between text-xs font-semibold uppercase text-slate-500"><span>{title}</span><span className="tabular-nums">{tasks.filter(task => task.checks.some(row => !ownOnly || row.userId === me)).length}/{tasks.length}</span></h4>
        <ul className="divide-y divide-slate-100">{tasks.map(task => checkRow(task, ownOnly))}</ul>
      </div>;

      return <div key={branch.id} className={card}>
        <h3 className="text-sm font-bold text-slate-900">{branch.name.replace(/^CABANG\s+/i, '')}</h3>
        {member && <div className="mt-3">
          {!mine?.checkIn && (!mine || mine.status === 'Hadir')
            ? <button type="button" disabled={busy} onClick={() => void attend(branch, 'check-in')} className="flex h-14 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 text-base font-bold text-white hover:bg-blue-700 disabled:opacity-50"><LogIn className="h-5 w-5" />{busy ? 'Menyimpan…' : 'Hadir'}</button>
            : mine.status === 'Hadir' && !mine.checkOut
              ? <button type="button" disabled={busy} onClick={() => void attend(branch, 'check-out')} className="flex h-14 w-full items-center justify-center gap-2 rounded-lg border-2 border-blue-600 bg-white text-base font-bold text-blue-700 disabled:opacity-50"><LogOut className="h-5 w-5" />Selesai · masuk {mine.checkIn}</button>
              : <p className="rounded-lg bg-slate-50 px-3 py-3 text-center text-sm text-slate-700">{mine.status === 'Hadir' ? `Masuk ${mine.checkIn} · Selesai ${mine.checkOut}` : `Tercatat ${mine.status}`}</p>}
        </div>}
        <div className="mt-3">
          <h4 className="text-xs font-semibold uppercase text-slate-500">Hadir {presentIds.size}</h4>
          {branch.attendance.length ? <ul className="mt-1 text-sm text-slate-800">{branch.attendance.map(row => <li key={row.userId} className="flex justify-between gap-3 py-1">
            <span className="min-w-0 break-words">{row.userName}</span>
            <span className="shrink-0 tabular-nums text-slate-600">{row.status !== 'Hadir' ? row.status : `${row.checkIn || '—'}${row.checkOut ? ` – ${row.checkOut}` : ''}`}</span>
          </li>)}</ul> : <p className="mt-1 text-sm text-slate-500">Belum ada yang absen.</p>}
          {absent.length > 0 && <p className="mt-1 text-xs text-amber-700">Belum absen: {absent.map(row => row.name).join(', ')}</p>}
          {board.canManage && branch.radius === null && <p className="mt-1 text-xs text-amber-700">Lokasi cabang belum diatur: absen belum dibatasi GPS.</p>}
        </div>
        {list('Tugas saya', myTasks, true)}
        {list('Tugas cabang', branchTasks, false)}
        {personTasks.length > 0 && <div className="mt-3 border-t border-slate-100 pt-3">
          <h4 className="text-xs font-semibold uppercase text-slate-500">Tugas orang</h4>
          <ul className="mt-1 text-sm">{personTasks.map(task => {
            const assignees = taskAssignees(task, branch.members);
            const missing = assignees.filter(row => !task.checks.some(check => check.userId === row.id));
            return <li key={task.id} className="py-1"><div className="flex justify-between gap-3"><span className="min-w-0 break-words text-slate-800">{task.title}</span><span className="shrink-0 tabular-nums text-slate-600">{assignees.length - missing.length}/{assignees.length}</span></div>
              {missing.length > 0 && <p className="text-xs text-slate-500">Belum: {missing.map(row => row.name).join(', ')}</p>}</li>;
          })}</ul>
        </div>}
      </div>;
    })}</div>
    {managing && <TeamTaskManager board={board} busy={busy} error={error} send={send} onClose={() => setManaging(false)} />}
  </section>;
}
