import { Link } from 'react-router-dom';
import MobileShortcuts from './MobileShortcuts';
import { ChevronRight, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import TeamBoard from './TeamBoard';

/** Dashboard teknisi: absen, tugas, dan WO miliknya. Tanpa angka uang. */
export default function TechnicianDashboard() {
  const { data, currentUser, currentBranchId, hasPermission } = useApp();
  const me = currentUser?.id || '';
  const myWorkOrders = data.workOrders
    .filter(row => (currentBranchId === 'ALL' || row.branchId === currentBranchId)
      && (row.status === 'Register' || row.status === 'Proses')
      && (row.technicianId === me || row.assistantTechnicianIds?.includes(me)))
    .sort((a, b) => a.date.localeCompare(b.date));

  return <div className="mx-auto w-full max-w-3xl space-y-4 pb-6">
    <header><h1 className="text-xl font-bold text-slate-950">Halo, {currentUser?.name}</h1></header>
    <MobileShortcuts />
    <TeamBoard branchId={currentBranchId} />
    {hasPermission('wo:view') && <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="flex justify-between text-base font-bold text-slate-900"><span>Pekerjaan saya</span><span className="tabular-nums text-slate-500">{myWorkOrders.length}</span></h2>
      {myWorkOrders.length ? <ul className="mt-2 divide-y divide-slate-100">{myWorkOrders.map(row => <li key={row.id}>
        <Link to={`/workorders?view=${row.id}`} className="flex items-center gap-3 py-3">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-slate-900">{row.plateNumber} <span className="font-normal text-slate-600">{row.vehicleInfo}</span></span>
            <span className="block truncate text-xs text-slate-500">{row.description || row.woNumber}</span>
            <span className="block text-xs text-slate-500">{row.status === 'Proses' ? 'Dikerjakan' : 'Register'} · {new Date(row.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
        </Link>
      </li>)}</ul> : <p className="mt-2 text-sm text-slate-500">Tidak ada pekerjaan yang ditugaskan kepada Anda.</p>}
    </section>}
    {hasPermission('wo:create') && <Link to="/workorders?new=1" className="flex h-12 items-center justify-center gap-2 rounded-lg bg-blue-600 text-sm font-bold text-white"><Plus className="h-5 w-5" />Buat WO</Link>}
  </div>;
}
