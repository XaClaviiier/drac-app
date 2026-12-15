import { useMemo, useState } from 'react';
import { Copy, Edit, Eye, KeyRound, Plus, Save, Search, Shield, Trash2, Unlock, Users, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { localDateKey } from '../lib/date';
import { api } from '../lib/apiClient';
import UserSessionsTab from '../components/UserSessionsTab';
import type { User, Role, Permission } from '../types';
import useAccurateDialogs from '../hooks/useAccurateDialogs';
import RoleEditor, { type RoleForm } from '../components/RoleEditor';

type PermissionModule = {
  id: string;
  name: string;
  description: string;
  permissions: Permission[];
};

const permissionModules: PermissionModule[] = [
  { id: 'dashboard', name: 'Dashboard', description: 'Ringkasan operasional', permissions: ['dashboard:view'] },
  { id: 'ai', name: 'Asisten AI', description: 'Pencarian data dan bantuan operasional', permissions: ['ai:view'] },
  { id: 'wo', name: 'Order Kerja', description: 'Pengecekan dan pengerjaan', permissions: ['wo:view', 'wo:create', 'wo:edit', 'wo:delete', 'wo:backdate'] },
  { id: 'invoice', name: 'Faktur Penjualan', description: 'Penerbitan dan perubahan faktur', permissions: ['invoice:view', 'invoice:create', 'invoice:edit', 'invoice:delete', 'invoice:backdate'] },
  { id: 'cash', name: 'Kas', description: 'Setoran tunai cabang tanpa akses laporan keuangan', permissions: ['cash:deposit'] },
  { id: 'payment', name: 'Pembayaran Pelanggan', description: 'Penerimaan dan koreksi pembayaran', permissions: ['payment:view', 'payment:create', 'payment:edit', 'payment:delete', 'payment:backdate'] },
  { id: 'customer', name: 'Pelanggan', description: 'Master pelanggan', permissions: ['customer:view', 'customer:create', 'customer:edit', 'customer:delete'] },
  { id: 'vehicle', name: 'Kendaraan', description: 'Register kendaraan', permissions: ['vehicle:view', 'vehicle:create', 'vehicle:edit', 'vehicle:delete'] },
  { id: 'item', name: 'Barang & Jasa', description: 'Master barang, jasa, dan stok', permissions: ['item:view', 'item:create', 'item:edit', 'item:delete'] },
  { id: 'stock_adjustment', name: 'Penyesuaian HPP', description: 'Koreksi nilai HPP tanpa mengubah jumlah stok', permissions: ['stock_adjustment:hpp'] },
  { id: 'item_usage', name: 'Pemakaian Barang', description: 'Pemakaian operasional, posting biaya, dan pembatalan', permissions: ['item_usage:view', 'item_usage:create', 'item_usage:edit', 'item_usage:post', 'item_usage:cancel', 'item_usage:delete'] },
  { id: 'stock_opname', name: 'Stok Opname', description: 'Perintah, hitung fisik, persetujuan, dan penghapusan opname', permissions: ['stock_opname:view', 'stock_opname:create', 'stock_opname:count', 'stock_opname:post', 'stock_opname:delete'] },
  { id: 'supplier', name: 'Supplier', description: 'Master pemasok', permissions: ['supplier:view', 'supplier:create', 'supplier:edit', 'supplier:delete'] },
  { id: 'receipt', name: 'Penerimaan Barang', description: 'Barang masuk gudang', permissions: ['receipt:view', 'receipt:create', 'receipt:edit', 'receipt:delete', 'receipt:supplier'] },
  { id: 'request', name: 'Order Barang', description: 'Order barang internal per cabang, dipenuhi lewat Penerimaan Barang', permissions: ['request:view', 'request:create', 'request:edit', 'request:delete'] },
  { id: 'purchase', name: 'Faktur Pembelian', description: 'Pembelian dan pembayaran', permissions: ['purchase:view', 'purchase:create', 'purchase:edit', 'purchase:delete', 'purchase:pay'] },
  { id: 'user', name: 'Pengguna', description: 'Akun pengguna', permissions: ['user:view', 'user:create', 'user:edit', 'user:delete'] },
  { id: 'role', name: 'Role & Hak Akses', description: 'Grup akses pengguna', permissions: ['role:view', 'role:create', 'role:edit', 'role:delete'] },
  { id: 'branch', name: 'Cabang', description: 'Master cabang', permissions: ['branch:view', 'branch:create', 'branch:edit', 'branch:delete', 'all_branches'] },
  { id: 'report', name: 'Laporan', description: 'Akses laporan per jenis', permissions: ['report:view', 'report:workorders', 'report:sales', 'report:purchases', 'report:inventory', 'report:stock_card', 'report:stock_movements', 'report:stock_opname', 'report:financial', 'report:performance', 'report:audit'] },
  { id: 'settings', name: 'Pengaturan', description: 'Konfigurasi sistem', permissions: ['settings:view', 'settings:edit'] },
];

const permLabels: Record<string, string> = {
  'dashboard:view': 'Lihat Dashboard',
  'ai:view': 'Akses Asisten AI',
  'invoice:view': 'Lihat Faktur', 'invoice:create': 'Buat Faktur', 'invoice:edit': 'Edit Faktur', 'invoice:delete': 'Hapus Faktur',
  'invoice:backdate': 'Input Faktur Tanggal Mundur',
  'payment:view': 'Lihat Pembayaran', 'payment:create': 'Buat Pembayaran', 'payment:edit': 'Edit Pembayaran', 'payment:delete': 'Hapus Pembayaran', 'payment:backdate': 'Input Pembayaran Tanggal Mundur',
  'wo:view': 'Lihat WO', 'wo:create': 'Buat WO', 'wo:edit': 'Edit WO', 'wo:delete': 'Hapus WO',
  'wo:backdate': 'Input WO Tanggal Mundur',
  'customer:view': 'Lihat Pelanggan', 'customer:create': 'Buat Pelanggan', 'customer:edit': 'Edit Pelanggan', 'customer:delete': 'Hapus Pelanggan',
  'vehicle:view': 'Lihat Kendaraan', 'vehicle:create': 'Buat Kendaraan', 'vehicle:edit': 'Edit Kendaraan', 'vehicle:delete': 'Hapus Kendaraan',
  'item:view': 'Lihat Barang/Jasa', 'item:create': 'Buat Barang/Jasa', 'item:edit': 'Edit Barang/Jasa', 'item:delete': 'Hapus Barang/Jasa',
  'stock_adjustment:hpp': 'Penyesuaian HPP (Stok Tetap)',
  'item_usage:view': 'Lihat Pemakaian', 'item_usage:create': 'Buat Pemakaian', 'item_usage:edit': 'Edit Draf Pemakaian', 'item_usage:post': 'Posting Pemakaian', 'item_usage:cancel': 'Batalkan Pemakaian', 'item_usage:delete': 'Hapus Draf Pemakaian',
  'stock_opname:view': 'Lihat Stok Opname', 'stock_opname:create': 'Buat Perintah Opname', 'stock_opname:count': 'Isi Hasil Hitung', 'stock_opname:post': 'Setujui dan Posting Opname', 'stock_opname:delete': 'Hapus Dokumen Opname',
  'user:view': 'Lihat User', 'user:create': 'Buat User', 'user:edit': 'Edit User', 'user:delete': 'Hapus User',
  'role:view': 'Lihat Role', 'role:create': 'Buat Role', 'role:edit': 'Edit Role', 'role:delete': 'Hapus Role',
  'branch:view': 'Lihat Cabang', 'branch:create': 'Buat Cabang', 'branch:edit': 'Edit Cabang', 'branch:delete': 'Hapus Cabang',
  'supplier:view': 'Lihat Supplier', 'supplier:create': 'Buat Supplier', 'supplier:edit': 'Edit Supplier', 'supplier:delete': 'Hapus Supplier',
  'receipt:view': 'Lihat Penerimaan', 'receipt:create': 'Buat Penerimaan', 'receipt:edit': 'Edit Penerimaan', 'receipt:delete': 'Hapus Penerimaan',
  'receipt:supplier': 'Petakan Supplier Penerimaan',
  'request:view': 'Lihat Order Barang', 'request:create': 'Buat Order Barang', 'request:edit': 'Edit dan Ajukan Order Barang', 'request:delete': 'Hapus Draf Order Barang', 'request:order': 'Tandai Dipesan / Diterima (tidak dipakai)',
  'purchase:view': 'Lihat Pembelian', 'purchase:create': 'Buat Pembelian', 'purchase:edit': 'Edit Pembelian', 'purchase:delete': 'Hapus Pembelian', 'purchase:pay': 'Bayar Pembelian',
  'settings:view': 'Lihat Pengaturan', 'settings:edit': 'Edit Pengaturan',
  'report:view': 'Lihat Semua Laporan (umum)', 'report:workorders': 'Laporan Order Kerja', 'report:sales': 'Laporan Penjualan', 'report:purchases': 'Laporan Pembelian', 'report:inventory': 'Stok per Gudang', 'report:stock_card': 'Kartu Stok', 'report:stock_movements': 'Mutasi per Gudang', 'report:stock_opname': 'Laporan Stok Opname', 'report:financial': 'Laporan Keuangan', 'report:performance': 'Kinerja & Bonus', 'report:audit': 'Audit Log',
  'cash:deposit': 'Kasir (Setoran Tunai)',
  'all_branches': 'Akses Semua Cabang',
};

export default function UsersAndRoles() {
  const { data, addUser, updateUser, deleteUser, addRole, updateRole, deleteRole, currentUser, hasPermission, refreshData } = useApp();
  const { askAccurateConfirmation, accurateDialogs } = useAccurateDialogs();

  const [activeTab, setActiveTab] = useState<'users' | 'roles' | 'sessions'>('users');
  const [search, setSearch] = useState('');

  // User modal
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [userForm, setUserForm] = useState({ username: '', name: '', email: '', password: '', roleId: '', branchId: '', branchIds: [] as string[], isActive: true });
  const [showPw, setShowPw] = useState(false);
  const [passwordUser, setPasswordUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState('');

  // Editor role
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [roleDraft, setRoleDraft] = useState<RoleForm | null>(null);
  const [roleError, setRoleError] = useState('');

  const filteredUsers = useMemo(() => {
    const q = search.toLowerCase();
    return data.users.filter((u) => u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q) || u.roleName.toLowerCase().includes(q));
  }, [data.users, search]);

  const unlockUser = async (user: User) => {
    if (!await askAccurateConfirmation({ title: 'Buka Blokir Login', message: `Buka blokir login untuk ${user.name}?`, confirmLabel: 'Buka Blokir' })) return;
    const result = await api.update('user-sessions', `${user.id}/unlock`, {});
    if (!result.success) { window.alert(result.message || 'Blokir gagal dibuka.'); return; }
    await refreshData();
  };

  const openUserModal = (user?: User) => {
    if (user) {
      setEditingUser(user);
      setUserForm({ username: user.username, name: user.name, email: user.email, password: '', roleId: user.roleId, branchId: user.branchId, branchIds: user.branchIds?.length ? user.branchIds : [user.branchId], isActive: user.isActive });
    } else {
      setEditingUser(null);
      setUserForm({ username: '', name: '', email: '', password: '', roleId: '', branchId: data.branches[0]?.id || '', branchIds: data.branches[0] ? [data.branches[0].id] : [], isActive: true });
    }
    setShowUserModal(true);
  };

  // role = ubah; source tanpa role = salin ke role baru.
  const openRoleEditor = (role?: Role, source: Role | undefined = role) => {
    setEditingRole(role || null);
    setRoleError('');
    setRoleDraft({
      code: role?.code || '',
      name: role?.name || (source ? `${source.name} (Salinan)` : ''),
      description: source?.description || '',
      permissions: source ? [...source.permissions] : [],
      isActive: source?.isActive ?? true,
      userIds: [],
    });
  };

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const role = data.roles.find((r) => r.id === userForm.roleId);
    const branch = data.branches.find((b) => b.id === userForm.branchId);
    const payload: User = {
      id: editingUser?.id || Date.now().toString(),
      username: userForm.username,
      name: userForm.name.toUpperCase(),
      email: userForm.email,
      password: editingUser ? (userForm.password || editingUser.password) : userForm.password,
      roleId: userForm.roleId,
      roleName: role?.name || '-',
      branchId: userForm.branchId,
      branchName: branch?.name || '-',
      branchIds: editingUser?.isOwner ? data.branches.filter(b=>b.isActive).map(b=>b.id) : userForm.branchIds,
      isActive: userForm.isActive,
      createdAt: editingUser?.createdAt || localDateKey(),
      lastLogin: editingUser?.lastLogin,
    };
    try {
      if (editingUser) await updateUser(editingUser.id, payload);
      else await addUser(payload);
      setShowUserModal(false);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Hak akses pengguna gagal disimpan');
    }
  };

  const saveRole = async (form: RoleForm) => {
    const isAdministratorRole = form.code.trim().toUpperCase() === 'ADM' || form.name.trim().toLowerCase() === 'administrator';
    const permissions = isAdministratorRole
      ? form.permissions
      : form.permissions.filter(permission => !permission.startsWith('supplier:'));
    const payload: Role = { id: editingRole?.id || Date.now().toString(), ...form, permissions, userIds: form.userIds.length ? form.userIds : undefined };
    setRoleError('');
    try {
      if (editingRole) await updateRole(editingRole.id, payload);
      else await addRole(payload);
      setRoleDraft(null);
    } catch (error) {
      setRoleError(error instanceof Error ? error.message : 'Role gagal disimpan');
    }
  };

  const canEdit = hasPermission('user:edit');
  const canDelete = hasPermission('user:delete');

  return (
    <div className="space-y-3 lg:-mt-5">
      {accurateDialogs}
      {/* Tabs */}
      <div className="flex gap-2 border-b border-gray-200">
        {[
          { key: 'users' as const, label: 'Pengguna', icon: Users },
          { key: 'roles' as const, label: 'Grup Akses', icon: Shield },
          ...(currentUser?.isOwner ? [{ key: 'sessions' as const, label: 'Sesi Pengguna', icon: KeyRound }] : []),
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.key}
              onClick={() => { setActiveTab(tab.key); setSearch(''); }}
              className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
                activeTab === tab.key ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <Icon className="h-4 w-4" /> {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'sessions' && <UserSessionsTab />}

      {/* ========== USERS TAB ========== */}
      {activeTab === 'users' && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative max-w-md flex-1">
              <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama, username, role..." className="w-full rounded-lg border border-gray-300 py-2.5 pl-10 pr-4 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
            </div>
            {hasPermission('user:create') && (
              <button onClick={() => openUserModal()} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 font-medium text-white shadow-lg shadow-blue-600/20 hover:bg-blue-700">
                <Plus className="h-4 w-4" /> User Baru
              </button>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            <div className="hidden grid-cols-[1.6fr_1fr_1fr_1fr_1.8fr_.7fr_auto] gap-3 bg-slate-100 px-4 py-3 text-xs font-semibold uppercase text-slate-600 md:grid"><span>Pengguna</span><span>Username</span><span>Password</span><span>Role</span><span>Akses Cabang</span><span>Status</span><span>Aksi</span></div>
            {filteredUsers.map((user) => (
              <div key={user.id} className="grid gap-3 border-t border-gray-100 p-4 first:border-0 md:grid-cols-[1.6fr_1fr_1fr_1fr_1.8fr_.7fr_auto] md:items-center">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-purple-600 font-bold text-white">{user.name.charAt(0)}</div>
                  <div className="flex items-center gap-3">
                    <div>
                      <p className="font-semibold text-gray-900">{user.name} {user.isOwner && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-700">OWNER UTAMA</span>}</p>
                      <p className="text-xs text-gray-500">{user.email}</p>
                    </div>
                  </div>
                </div>
                <span className="font-mono text-sm text-gray-700">{user.username}</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-sm tracking-wider text-gray-500">••••••••</span>
                  {canEdit && <button title="Atur ulang password" onClick={()=>{setPasswordUser(user);setNewPassword('')}} className="rounded p-1.5 text-blue-600 hover:bg-blue-50"><Eye className="h-4 w-4" /></button>}
                </div>
                <span className="text-sm">{user.roleName}</span>
                <div className="flex flex-wrap gap-1">{(user.branchIds||[user.branchId]).map(id=><span key={id} className="rounded bg-blue-50 px-2 py-1 text-xs text-blue-700">{data.branches.find(b=>b.id===id)?.name||id}</span>)}</div>
                <span className={`w-fit rounded-full px-2.5 py-0.5 text-xs font-medium ${user.isBlocked ? 'bg-red-100 text-red-700' : user.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>{user.isBlocked ? 'Diblokir' : user.isActive ? 'Aktif' : 'Nonaktif'}</span>
                <div className="flex gap-2">
                  {canEdit && (
                    <button title="Edit" onClick={() => openUserModal(user)} className="rounded-lg border p-2 text-gray-700"><Edit className="h-4 w-4" /></button>
                  )}
                  {canEdit && user.isBlocked && (
                    <button title="Buka blokir" onClick={() => void unlockUser(user)} className="rounded-lg border border-emerald-200 p-2 text-emerald-700"><Unlock className="h-4 w-4" /></button>
                  )}
                  {canDelete && !user.isProtected && user.id !== currentUser?.id && (
                    <button title="Hapus" onClick={async () => { if (await askAccurateConfirmation({ title: 'Konfirmasi Penghapusan', message: `Hapus user ${user.name}?`, confirmLabel: 'Hapus', destructive: true })) deleteUser(user.id); }} className="rounded-lg border border-red-200 p-2 text-red-600"><Trash2 className="h-4 w-4" /></button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* ========== ROLES TAB ========== */}
      {activeTab === 'roles' && roleDraft && (
        <RoleEditor
          key={editingRole?.id || 'new'}
          title={editingRole ? `Ubah Grup Akses — ${editingRole.name}` : 'Grup Akses Baru'}
          roleId={editingRole?.id || null}
          users={data.users}
          canAssign={!!currentUser?.isOwner}
          initial={roleDraft}
          modules={permissionModules}
          labels={permLabels}
          saveError={roleError}
          onSave={saveRole}
          onCancel={() => setRoleDraft(null)}
        />
      )}
      {activeTab === 'roles' && !roleDraft && (
        <>
          <div className="flex justify-end">
            {hasPermission('role:create') && (
              <button type="button" onClick={() => openRoleEditor()} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 font-medium text-white hover:bg-blue-700">
                <Plus className="h-4 w-4" /> Grup Akses Baru
              </button>
            )}
          </div>
          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
            {data.roles.map((role) => {
              const userCount = data.users.filter(user => user.roleId === role.id).length;
              return (
                <div key={role.id} className="flex flex-wrap items-center gap-3 border-t border-gray-100 px-4 py-3 first:border-0">
                  <div className="min-w-48 flex-1">
                    <p className="font-semibold text-gray-900">{role.name} <span className="font-mono text-xs text-blue-700">{role.code}</span>{!role.isActive && <span className="ml-2 text-xs text-gray-500">Nonaktif</span>}</p>
                    <p className="text-xs text-gray-500">{role.description || '-'}</p>
                  </div>
                  <span className="text-sm text-gray-600">{role.permissions.length} hak akses</span>
                  {hasPermission('user:view') && <span className="w-28 text-sm text-gray-600">{userCount} pengguna</span>}
                  <div className="flex gap-1">
                    {hasPermission('role:create') && <button type="button" title="Salin role" aria-label={`Salin role ${role.name}`} onClick={() => openRoleEditor(undefined, role)} className="rounded p-1.5 text-gray-600 hover:bg-gray-100"><Copy className="h-4 w-4" /></button>}
                    {hasPermission('role:edit') && <button type="button" title="Ubah role" aria-label={`Ubah role ${role.name}`} onClick={() => openRoleEditor(role)} className="rounded p-1.5 text-blue-600 hover:bg-blue-100"><Edit className="h-4 w-4" /></button>}
                    {hasPermission('role:delete') && <button type="button" title="Hapus role" aria-label={`Hapus role ${role.name}`} onClick={async () => { if (await askAccurateConfirmation({ title: 'Konfirmasi Penghapusan', message: `Hapus role ${role.name}?`, confirmLabel: 'Hapus', destructive: true })) await deleteRole(role.id).catch((error: Error) => window.alert(error.message)); }} className="rounded p-1.5 text-red-600 hover:bg-red-100"><Trash2 className="h-4 w-4" /></button>}
                  </div>
                </div>
              );
            })}
            {!data.roles.length && <p className="p-6 text-center text-sm text-gray-500">Belum ada role.</p>}
          </div>
        </>
      )}

      {/* ========== USER MODAL ========== */}
      {showUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <h3 className="text-lg font-semibold text-gray-900">{editingUser ? 'Edit Pengguna' : 'Pengguna Baru'}</h3>
              <button onClick={() => setShowUserModal(false)} className="rounded-lg p-2 hover:bg-gray-100"><X className="h-5 w-5 text-gray-500" /></button>
            </div>
            <form onSubmit={saveUser} className="space-y-4 p-6">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Username *</label>
                  <input required value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value })} className="w-full rounded-lg border border-gray-300 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Nama Lengkap *</label>
                  <input required value={userForm.name} onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} className="w-full rounded-lg border border-gray-300 px-4 py-2.5  outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Email *</label>
                  <input type="email" required value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} className="w-full rounded-lg border border-gray-300 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Password {editingUser ? '(kosongkan jika tidak diubah)' : '*'}</label>
                  <div className="relative">
                    <input type={showPw ? 'text' : 'password'} value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} className="w-full rounded-lg border border-gray-300 px-4 py-2.5 pr-10 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
                    <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"><Eye className="h-4 w-4" /></button>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Role *</label>
                  <select required value={userForm.roleId} onChange={(e) => setUserForm({ ...userForm, roleId: e.target.value })} className="w-full rounded-lg border border-gray-300 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500">
                    <option value="">Pilih role...</option>
                    {data.roles.filter((r) => r.isActive).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Cabang Utama *</label>
                  <select required value={userForm.branchId} onChange={(e) => setUserForm({ ...userForm, branchId: e.target.value })} className="w-full rounded-lg border border-gray-300 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500">
                    {data.branches.filter((b) => b.isActive).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
              </div>
              <div><label className="mb-2 block text-sm font-medium text-gray-700">Hak Akses Cabang *</label><div className="grid gap-2 sm:grid-cols-2">{data.branches.filter(b=>b.isActive).map(b=><label key={b.id} className="flex items-center gap-2 rounded-lg border p-3 text-sm"><input type="checkbox" disabled={!!editingUser?.isOwner} checked={!!editingUser?.isOwner||userForm.branchIds.includes(b.id)} onChange={e=>setUserForm({...userForm,branchIds:e.target.checked?[...userForm.branchIds,b.id]:userForm.branchIds.filter(id=>id!==b.id)})}/>{b.name}</label>)}</div></div>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={userForm.isActive} onChange={(e) => setUserForm({ ...userForm, isActive: e.target.checked })} className="h-4 w-4 rounded text-blue-600" />
                Aktif
              </label>
              <div className="flex justify-end gap-3 border-t border-gray-200 pt-4">
                <button type="button" onClick={() => setShowUserModal(false)} className="rounded-lg border border-gray-300 px-5 py-2.5 font-medium text-gray-700 hover:bg-gray-50">Batal</button>
                <button type="submit" className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 font-medium text-white hover:bg-blue-700"><Save className="h-4 w-4" /> Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {passwordUser && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"><form onSubmit={async e=>{e.preventDefault();const r=await api.update('users',passwordUser.id+'/password',{newPassword});if(r.success){setPasswordUser(null);alert('Password berhasil diubah')}else alert(r.message)}} className="w-full max-w-sm space-y-4 rounded-xl bg-white p-6"><h3 className="font-semibold">Ubah Password — {passwordUser.name}</h3><input required minLength={6} type="password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} placeholder="Password baru, minimal 6 karakter" className="w-full rounded-lg border px-3 py-2"/><div className="flex justify-end gap-2"><button type="button" onClick={()=>setPasswordUser(null)} className="rounded-lg border px-4 py-2">Batal</button><button className="rounded-lg bg-blue-600 px-4 py-2 text-white">Simpan</button></div></form></div>}

    </div>
  );
}
