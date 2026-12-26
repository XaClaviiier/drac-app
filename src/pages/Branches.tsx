import { Fragment, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, Plus, Save } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/apiClient';
import BranchCashMappingSettings from '../components/BranchCashMappingSettings';
import useAccurateDialogs from '../hooks/useAccurateDialogs';
import type { Branch } from '../types';

type DetailTab = 'Umum' | 'Dokumen' | 'Kas & Akun' | 'Gudang' | 'Pengguna';
type LedgerAccount = { id: string; code: string; name: string; accountType: string; detailType?: string | null; normalBalance?: string; parentId?: string | null; isActive?: boolean };

const MAIN_BRANCH_ID = 'BR-001';
const emptyForm = { code: '', name: '', address: '', phone: '', personInCharge: '', reviewUrl: '', isActive: true, documentCode: '', cashLedgerAccountId: '', bankLedgerAccountId: '', accountMapping: {} as Record<string, string> };

// Akun per cabang yang bisa dipilih saat membuat cabang. Kosong = ikut default
// global, lalu cabang utama. Harus sejajar dengan BRANCH_COA_FIELDS di api/branch-setup.php.
const newBranchAccountGroups: Array<{ title: string; rows: Array<{ key: string; label: string; types: string[] }> }> = [
  { title: 'Persediaan & HPP', rows: [
    { key: 'inventoryUsageCoaId', label: 'Biaya pemakaian barang', types: ['Expense'] },
    { key: 'cogsCoaId', label: 'Beban pokok penjualan', types: ['Expense'] },
    { key: 'stockVarianceCoaId', label: 'Beban selisih stok', types: ['Expense'] },
    { key: 'inventoryAdjustmentCoaId', label: 'Akun penyesuaian persediaan', types: ['Equity', 'Expense'] },
  ] },
  { title: 'Beban Cabang', rows: [
    { key: 'salaryExpenseCoaId', label: 'Beban gaji', types: ['Expense'] },
    { key: 'operatingExpenseCoaId', label: 'Beban operasional', types: ['Expense'] },
  ] },
];
const inputClass = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:bg-gray-100';
const primaryButton = 'inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50';

export default function Branches() {
  const { data, currentUser, addBranch, updateBranch, deleteBranch, hasPermission } = useApp();
  const { askAccurateConfirmation, accurateDialogs } = useAccurateDialogs();
  const [searchParams, setSearchParams] = useSearchParams();
  // null = daftar, 'new' = cabang baru, selain itu id cabang.
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<DetailTab>('Umum');
  const [form, setForm] = useState(emptyForm);
  const [ledgers, setLedgers] = useState<LedgerAccount[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [access, setAccess] = useState<string[]>([]);

  const branch = data.branches.find(item => item.id === selected);
  const isNew = selected === 'new';
  const canSave = isNew ? hasPermission('branch:create') : hasPermission('branch:edit');
  const documentCodes = data.settings.branchDocumentCodes || {};
  const isMain = selected === MAIN_BRANCH_ID;
  const canAssign = !!currentUser?.isOwner;
  const staff = data.users.filter(user => !user.isOwner);
  const branchIdsOf = (user: (typeof data.users)[number]) => (user.branchIds?.length ? user.branchIds : [user.branchId]);

  // Tautan dalam: /branches?branch=<id>&tab=akun membuka tab Kas & Akun cabang itu.
  const deepBranchId = searchParams.get('branch');
  useEffect(() => {
    if (!deepBranchId || !data.branches.length) return;
    const target = data.branches.find(item => item.id === deepBranchId);
    if (!target) return;
    open(target);
    if (searchParams.get('tab') === 'akun' && hasPermission('settings:edit')) setTab('Kas & Akun');
    setSearchParams({}, { replace: true });
  }, [deepBranchId, data.branches.length]);

  useEffect(() => {
    if (!isNew || !hasPermission('settings:view')) return;
    api.get<LedgerAccount[]>('chart-of-accounts').then(result => { if (result.success) setLedgers(result.data || []); });
  }, [isNew]);

  const parentIds = new Set(ledgers.map(account => account.parentId).filter(Boolean));
  const detailLedgers = ledgers.filter(account => account.isActive !== false && !parentIds.has(account.id));
  const cashLedgers = ledgers.filter(account => account.accountType === 'Asset' && account.detailType === 'Kas & Bank'
    && account.normalBalance === 'Debit' && account.isActive !== false && !parentIds.has(account.id));

  const open = (next: Branch | 'new') => {
    setError(''); setNotice(''); setTab('Umum');
    if (next === 'new') { setForm(emptyForm); setSelected('new'); return; }
    setForm({ ...emptyForm, code: next.code, name: next.name, address: next.address || '', phone: next.phone || '', personInCharge: next.personInCharge || '', reviewUrl: next.reviewUrl || '', isActive: next.isActive, documentCode: documentCodes[next.id] || '' });
    setSelected(next.id);
    setAccess(staff.filter(user => branchIdsOf(user).includes(next.id)).map(user => user.id));
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true); setError(''); setNotice('');
    const payload: Branch = { id: isNew ? Date.now().toString() : selected!, ...form, documentCode: form.documentCode || undefined };
    try {
      if (isNew) {
        await addBranch(payload); setSelected(payload.id);
        // Buka tab akun supaya pengguna langsung memeriksa hasil pengisian otomatis.
        if (hasPermission('settings:edit')) setTab('Kas & Akun');
        setNotice('Cabang dibuat beserta gudang utamanya. Periksa akun cabang di bawah.');
      }
      else { await updateBranch(payload.id, payload); setNotice('Perubahan disimpan.'); }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Cabang gagal disimpan');
    } finally { setSaving(false); }
  };

  const saveAccess = async () => {
    if (!branch) return;
    setSaving(true); setError(''); setNotice('');
    try { await updateBranch(branch.id, { ...branch, userIds: access }); setNotice('Pengguna cabang disimpan.'); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Pengguna cabang gagal disimpan'); }
    finally { setSaving(false); }
  };

  const deactivate = async () => {
    if (!branch || !await askAccurateConfirmation({ title: 'Nonaktifkan Cabang', message: `Nonaktifkan cabang ${branch.name}? Riwayat transaksi tetap tersimpan.`, confirmLabel: 'Nonaktifkan', destructive: true })) return;
    try { await deleteBranch(branch.id); setSelected(null); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Cabang gagal dinonaktifkan'); }
  };

  const warehouses = data.warehouses.filter(item => item.branchId === selected);
  const missing = branch ? [
    !documentCodes[branch.id] && 'kode dokumen',
    !warehouses.some(item => item.isDefault && item.isActive) && 'gudang utama',
  ].filter(Boolean) : [];

  const field = (label: string, control: ReactNode, hint?: string) => (
    <label className="block text-sm font-medium text-gray-700">
      <span className="mb-1 block">{label}</span>
      {control}
      {hint && <span className="mt-1 block text-xs font-normal text-gray-500">{hint}</span>}
    </label>
  );
  const text = (key: 'code' | 'name' | 'address' | 'phone' | 'personInCharge' | 'reviewUrl', required = false, type = 'text') => (
    <input type={type} required={required} disabled={!canSave} className={inputClass} value={form[key]}
      onChange={event => setForm({ ...form, [key]: key === 'code' ? event.target.value.toUpperCase() : event.target.value })} />
  );
  const documentCodeField = field('Kode dokumen *', (
    <input required maxLength={1} disabled={!canSave} className={`${inputClass} max-w-24 uppercase`} value={form.documentCode}
      onChange={event => setForm({ ...form, documentCode: event.target.value.toUpperCase().replace(/[^A-Z]/g, '') })} />
  ), 'Satu huruf yang berbeda untuk tiap cabang. Dipakai pada nomor WO, faktur, dan penerimaan.');
  const ledgerField = (key: 'cashLedgerAccountId' | 'bankLedgerAccountId', label: string) => field(label, (
    <select className={inputClass} value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })}>
      <option value="">Atur nanti</option>
      {cashLedgers.map(account => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
    </select>
  ), 'Akun perkiraan tersendiri, belum dipakai kas/bank lain.');

  const saveBar = canSave && (
    <div className="flex flex-wrap justify-between gap-3 border-t border-gray-200 pt-4">
      {!isNew && !isMain && branch?.isActive && hasPermission('branch:delete')
        ? <button type="button" onClick={deactivate} className="rounded-lg border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50">Nonaktifkan</button>
        : <span />}
      <button type="submit" disabled={saving} className={primaryButton}><Save className="h-4 w-4" /> {saving ? 'Menyimpan...' : 'Simpan'}</button>
    </div>
  );

  if (selected === null) {
    return (
      <div className="space-y-3">
        {accurateDialogs}
        {hasPermission('branch:create') && <div className="flex justify-end"><button type="button" onClick={() => open('new')} className={primaryButton}><Plus className="h-4 w-4" /> Cabang Baru</button></div>}
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <div className="hidden grid-cols-[1fr_2fr_1fr_.6fr_.7fr] gap-3 bg-slate-100 px-4 py-3 text-xs font-semibold uppercase text-slate-600 md:grid"><span>Kode</span><span>Nama</span><span>Telepon</span><span>Dokumen</span><span>Status</span></div>
          {data.branches.map(item => (
            <button type="button" key={item.id} onClick={() => open(item)} className="grid w-full gap-1 border-t border-gray-100 px-4 py-3 text-left text-sm first:border-0 hover:bg-blue-50 md:grid-cols-[1fr_2fr_1fr_.6fr_.7fr] md:items-center md:gap-3">
              <span className="font-mono text-blue-700">{item.code}</span>
              <span className="font-semibold text-gray-900">{item.name}{item.id === MAIN_BRANCH_ID && <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">Cabang Utama</span>}</span>
              <span className="text-gray-600">{item.phone || '-'}</span>
              <span className="font-mono">{documentCodes[item.id] || <span className="text-amber-700">belum</span>}</span>
              <span className={item.isActive ? 'text-emerald-700' : 'text-gray-500'}>{item.isActive ? 'Aktif' : 'Nonaktif'}</span>
            </button>
          ))}
          {!data.branches.length && <p className="p-6 text-center text-sm text-gray-500">Belum ada cabang.</p>}
        </div>
      </div>
    );
  }

  const tabs: DetailTab[] = isNew ? [] : ['Umum', 'Dokumen', ...(hasPermission('settings:edit') ? ['Kas & Akun' as const] : []), 'Gudang', 'Pengguna'];
  return (
    <div className="space-y-3">
      {accurateDialogs}
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setSelected(null)} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"><ArrowLeft className="h-4 w-4" /> Daftar</button>
        <h2 className="text-lg font-semibold text-gray-900">{isNew ? 'Cabang Baru' : branch?.name}</h2>
      </div>
      {!isNew && branch && (missing.length
        ? <p className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"><AlertTriangle className="h-4 w-4" /> Belum lengkap: {missing.join(', ')}.</p>
        : <p className="flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Kode dokumen dan gudang utama sudah ada.</p>)}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>}
      {!isNew && !branch && <p role="alert" className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"><AlertTriangle className="h-4 w-4" /> Cabang ini belum bisa diakses oleh akun Anda. Minta Owner memberi akses lewat tab Pengguna, lalu muat ulang halaman.</p>}

      <div className="rounded-xl border border-gray-200 bg-white">
        {!!tabs.length && (
          <div className="flex overflow-x-auto border-b border-gray-200 px-2">
            {tabs.map(name => <button type="button" key={name} onClick={() => setTab(name)} className={`shrink-0 border-b-2 px-4 py-3 text-sm font-medium ${tab === name ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>{name}</button>)}
          </div>
        )}
        <div className="p-4">
          {(isNew || tab === 'Umum' || tab === 'Dokumen') && (
            <form onSubmit={save} className="max-w-3xl space-y-4">
              {(isNew || tab === 'Umum') && <>
                <div className="grid gap-4 md:grid-cols-2">{field('Kode cabang *', text('code', true))}{field('Nama cabang *', text('name', true))}</div>
                {field('Alamat', text('address'))}
                <div className="grid gap-4 md:grid-cols-2">{field('Telepon', text('phone'))}{field('Penanggung jawab', text('personInCharge'))}</div>
                {field('Link Google Review', text('reviewUrl', false, 'url'), 'Dipakai pada template WhatsApp Minta Ulasan.')}
                <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" disabled={!canSave || isMain} checked={form.isActive} onChange={event => setForm({ ...form, isActive: event.target.checked })} className="h-4 w-4 rounded" /> Aktif</label>
              </>}
              {(isNew || tab === 'Dokumen') && documentCodeField}
              {isNew && hasPermission('settings:view') && <fieldset className="space-y-4 border-t border-gray-200 pt-4">
                <legend className="pr-2 text-sm font-semibold text-gray-900">Akun cabang</legend>
                <p className="text-xs text-gray-500">Akun yang dikosongkan mengikuti default Pengaturan, lalu cabang utama. Semuanya bisa diubah nanti di tab Kas &amp; Akun.</p>
                <div className="grid gap-4 md:grid-cols-2">{ledgerField('cashLedgerAccountId', 'Akun kas tunai')}{ledgerField('bankLedgerAccountId', 'Akun bank / transfer')}</div>
                {newBranchAccountGroups.map(group => <div key={group.title} className="grid gap-4 md:grid-cols-2">
                  {group.rows.map(row => <Fragment key={row.key}>{field(row.label, (
                    <select className={inputClass} value={form.accountMapping[row.key] || ''} onChange={event => setForm({ ...form, accountMapping: { ...form.accountMapping, [row.key]: event.target.value } })}>
                      <option value="">Ikuti default</option>
                      {detailLedgers.filter(account => row.types.includes(account.accountType)).map(account => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
                    </select>
                  ))}</Fragment>)}
                </div>)}
              </fieldset>}
              {saveBar}
            </form>
          )}
          {!isNew && tab === 'Kas & Akun' && branch && <BranchCashMappingSettings branch={branch} />}
          {!isNew && tab === 'Gudang' && (
            <div className="space-y-2">
              {warehouses.map(item => <p key={item.id} className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm"><span className="font-mono text-blue-700">{item.code}</span> · {item.name}{item.isDefault && ' · utama'}{!item.isActive && ' · nonaktif'}</p>)}
              {!warehouses.length && <p className="text-sm text-gray-500">Belum ada gudang untuk cabang ini.</p>}
              {hasPermission('item:view') && <Link to="/warehouses" className="inline-block text-sm font-semibold text-blue-700 hover:underline">Kelola gudang</Link>}
            </div>
          )}
          {!isNew && tab === 'Pengguna' && (
            <div className="space-y-2">
              <p className="text-xs text-gray-500">Owner selalu punya akses. Pengguna yang cabang utamanya di sini tidak bisa dicabut.{!canAssign && ' Hanya Owner yang dapat mengubah.'}</p>
              {canAssign && !!staff.length && <label className="flex items-center gap-2 text-sm font-semibold text-gray-900"><input type="checkbox" className="h-4 w-4 rounded" checked={staff.every(user => access.includes(user.id) || user.branchId === selected)} onChange={event => setAccess(event.target.checked ? staff.map(user => user.id) : [])} /> Semua pengguna</label>}
              <div className="grid gap-2 sm:grid-cols-2">
                {staff.map(user => {
                  const home = user.branchId === selected;
                  return (
                    <label key={user.id} className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2.5 text-sm">
                      <input type="checkbox" className="h-4 w-4 rounded" disabled={home || !canAssign} checked={home || access.includes(user.id)}
                        onChange={event => setAccess(current => event.target.checked ? [...current, user.id] : current.filter(id => id !== user.id))} />
                      <span className="font-semibold text-gray-900">{user.name}</span>
                      <span className="ml-auto text-xs text-gray-500">{home ? 'cabang utama' : user.roleName}</span>
                    </label>
                  );
                })}
              </div>
              {!staff.length && <p className="text-sm text-gray-500">Belum ada pengguna selain Owner.</p>}
              {canAssign && !!staff.length && <div className="flex justify-end"><button type="button" onClick={saveAccess} disabled={saving} className={primaryButton}><Save className="h-4 w-4" /> Simpan pengguna</button></div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
