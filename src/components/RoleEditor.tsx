import { useState, type FormEvent } from 'react';
import { ArrowLeft, Save, Search } from 'lucide-react';
import { PERMISSION_GROUPS, ROLE_TEMPLATES, forcedRolePermissions, permissionColumn, togglePermission, viewOnlyPermissions, type PermissionColumn } from '../lib/roleMatrix';
import type { Permission } from '../types';

export type RoleForm = { code: string; name: string; description: string; permissions: Permission[]; isActive: boolean; userIds: string[] };
export type GroupUser = { id: string; name: string; roleId: string; roleName: string; isOwner?: boolean };
type PermissionModule = { id: string; name: string; description: string; permissions: Permission[] };

const COLUMNS: Array<[PermissionColumn, string]> = [['view', 'Lihat'], ['create', 'Buat'], ['edit', 'Ubah'], ['delete', 'Hapus'], ['other', 'Lainnya']];
const inputClass = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20';

export default function RoleEditor({ title, roleId, users, canAssign, initial, modules, labels, saveError, onSave, onCancel }: {
  title: string;
  roleId: string | null;
  users: GroupUser[];
  canAssign: boolean;
  initial: RoleForm;
  modules: PermissionModule[];
  labels: Record<string, string>;
  saveError: string;
  onSave: (form: RoleForm) => Promise<void>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState(initial);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<'umum' | 'akses'>('umum');
  const [formError, setFormError] = useState('');

  const isAdministrator = form.code.trim().toUpperCase() === 'ADM' || form.name.trim().toLowerCase() === 'administrator';
  const forced = forcedRolePermissions(form.code, form.name);
  const visible = modules.filter(module => (module.id !== 'supplier' || isAdministrator));
  const query = search.trim().toLowerCase();
  const matches = (module: PermissionModule) => !query || `${module.name} ${module.description} ${module.permissions.map(item => labels[item] || item).join(' ')}`.toLowerCase().includes(query);
  const allVisible = visible.flatMap(module => module.permissions);
  const has = (permission: Permission) => form.permissions.includes(permission) || forced.includes(permission);

  const toggle = (module: PermissionModule, permission: Permission) =>
    setForm(current => ({ ...current, permissions: togglePermission(module.permissions, current.permissions, permission) }));
  const toggleModule = (module: PermissionModule, enabled: boolean) =>
    setForm(current => ({
      ...current,
      permissions: enabled ? Array.from(new Set([...current.permissions, ...module.permissions])) : current.permissions.filter(item => !module.permissions.includes(item)),
    }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.code.trim() || !form.name.trim()) { setTab('umum'); setFormError('Kode dan nama grup wajib diisi.'); return; }
    setFormError('');
    setSaving(true);
    try { await onSave(form); } finally { setSaving(false); }
  };

  const checkbox = (module: PermissionModule, permission: Permission, showLabel: boolean) => (
    <label key={permission} title={labels[permission] || permission} className={`inline-flex items-center gap-1.5 ${showLabel ? 'text-xs text-gray-700' : ''}`}>
      <input type="checkbox" aria-label={labels[permission] || permission} disabled={forced.includes(permission)} checked={has(permission)} onChange={() => toggle(module, permission)} className="h-4 w-4 rounded border-gray-300" />
      {showLabel && (labels[permission] || permission)}
    </label>
  );

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={onCancel} className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"><ArrowLeft className="h-4 w-4" /> Daftar</button>
        <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
        <span className="text-xs text-gray-500">{allVisible.filter(has).length} dari {allVisible.length} hak akses</span>
        <button type="submit" disabled={saving} className="ml-auto inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"><Save className="h-4 w-4" /> {saving ? 'Menyimpan...' : 'Simpan'}</button>
      </div>
      {(formError || saveError) && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{formError || saveError}</p>}

      <div className="flex border-b border-gray-200">
        {([['umum', 'Umum'], ['akses', 'Hak Akses']] as const).map(([key, label]) => <button type="button" key={key} onClick={() => setTab(key)} className={`border-b-2 px-4 py-2.5 text-sm font-medium ${tab === key ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>{label}</button>)}
      </div>

      {tab === 'umum' && <>
      <div className="grid gap-3 rounded-xl border border-gray-200 bg-white p-4 md:grid-cols-[140px_1fr_2fr_auto] md:items-end">
        <label className="text-sm font-medium text-gray-700">Kode *<input required value={form.code} onChange={event => setForm({ ...form, code: event.target.value.toUpperCase() })} className={`${inputClass} mt-1 font-mono uppercase`} /></label>
        <label className="text-sm font-medium text-gray-700">Nama grup *<input required value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} className={`${inputClass} mt-1`} /></label>
        <label className="text-sm font-medium text-gray-700">Keterangan<input value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} className={`${inputClass} mt-1`} /></label>
        <label className="flex items-center gap-2 pb-2.5 text-sm text-gray-700"><input type="checkbox" checked={form.isActive} onChange={event => setForm({ ...form, isActive: event.target.checked })} className="h-4 w-4 rounded" /> Aktif</label>
      </div>

      <section className="rounded-xl border border-gray-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-gray-900">Daftar Pengguna</h3>
        <p className="mb-3 text-xs text-gray-500">{canAssign
          ? 'Satu pengguna hanya punya satu grup. Centang untuk memindahkannya ke grup ini; untuk mengeluarkan, centang di grup lain.'
          : 'Hanya Owner yang dapat memindahkan pengguna.'}</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {users.filter(user => !user.isOwner).map(user => {
            const member = !!roleId && user.roleId === roleId;
            return (
              <label key={user.id} className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm">
                <input type="checkbox" className="h-4 w-4 rounded" disabled={member || !canAssign} checked={member || form.userIds.includes(user.id)}
                  onChange={event => setForm(current => ({ ...current, userIds: event.target.checked ? [...current.userIds, user.id] : current.userIds.filter(id => id !== user.id) }))} />
                <span className="font-medium text-gray-900">{user.name}</span>
                <span className="ml-auto text-xs text-gray-500">{member ? 'anggota' : user.roleName}</span>
              </label>
            );
          })}
        </div>
      </section>
      </>}

      {tab === 'akses' && <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Cari modul atau hak akses..." className={`${inputClass} pl-9`} />
        </div>
        <span className="text-xs text-gray-500">Isi dari template:</span>
        {ROLE_TEMPLATES.map(template => <button type="button" key={template.name} onClick={() => setForm(current => ({ ...current, permissions: [...template.permissions] }))} className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50">{template.name}</button>)}
        <button type="button" onClick={() => setForm(current => ({ ...current, permissions: viewOnlyPermissions(current.permissions) }))} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100">Hanya lihat</button>
        <button type="button" onClick={() => setForm(current => ({ ...current, permissions: [] }))} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100">Kosongkan</button>
      </div>
      {forced.length > 0 && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Role Teknisi selalu memiliki hak dasar WO, pelanggan, kendaraan, dan barang. Centang yang terkunci tidak bisa dicabut.</p>}

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-slate-100 text-xs font-semibold uppercase text-slate-600">
            <tr><th className="px-4 py-3 text-left">Modul</th>{COLUMNS.map(([key, label]) => <th key={key} className={`px-3 py-3 ${key === 'other' ? 'text-left' : 'w-20 text-center'}`}>{label}</th>)}</tr>
          </thead>
          {PERMISSION_GROUPS.map(group => {
            const rows = visible.filter(module => group.modules.includes(module.id) && matches(module));
            if (!rows.length) return null;
            return (
              <tbody key={group.name} className="divide-y divide-gray-100">
                <tr><th colSpan={COLUMNS.length + 1} className="bg-gray-50 px-4 py-1.5 text-left text-xs font-semibold text-gray-500">{group.name}</th></tr>
                {rows.map(module => (
                  <tr key={module.id} className="align-top hover:bg-blue-50/40">
                    <th scope="row" className="px-4 py-2.5 text-left font-medium text-gray-800">
                      <label className="inline-flex items-center gap-2" title={module.description}>
                        <input type="checkbox" aria-label={`Semua hak ${module.name}`} checked={module.permissions.every(has)} onChange={event => toggleModule(module, event.target.checked)} className="h-4 w-4 rounded border-gray-300" />
                        {module.name}
                      </label>
                    </th>
                    {COLUMNS.map(([key]) => (
                      <td key={key} className={`px-3 py-2.5 ${key === 'other' ? '' : 'text-center'}`}>
                        <span className="inline-flex flex-wrap gap-x-4 gap-y-1.5">
                          {module.permissions.filter(item => permissionColumn(item) === key).map(item => checkbox(module, item, key === 'other'))}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
      </div>
      </>}
    </form>
  );
}
