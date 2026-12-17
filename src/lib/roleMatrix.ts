import type { Permission } from '../types';

export type PermissionColumn = 'view' | 'create' | 'edit' | 'delete' | 'other';

export function permissionColumn(permission: string): PermissionColumn {
  const action = permission.split(':')[1];
  return action === 'view' || action === 'create' || action === 'edit' || action === 'delete' ? action : 'other';
}

/** Menyalakan hak selain Lihat ikut menyalakan Lihat; mematikan Lihat mematikan modulnya. */
export function togglePermission(modulePermissions: Permission[], current: Permission[], permission: Permission): Permission[] {
  const view = modulePermissions.find(item => item.endsWith(':view'));
  if (current.includes(permission)) {
    return current.filter(item => (permission === view ? !modulePermissions.includes(item) : item !== permission));
  }
  const next = [...current, permission];
  if (view && permission !== view && !next.includes(view)) next.push(view);
  return next;
}

/** Preset "Hanya lihat": sisakan hak Lihat, laporan, dan cakupan semua cabang; buang hak yang mengubah data. */
export function viewOnlyPermissions(current: Permission[]): Permission[] {
  return current.filter(permission => permission === 'all_branches' || permission.endsWith(':view') || permission.startsWith('report:'));
}

const TECHNICIAN_PERMISSIONS: Permission[] = [
  'ai:view',
  'wo:view', 'wo:create', 'wo:edit',
  'customer:view', 'customer:create', 'customer:edit',
  'vehicle:view', 'vehicle:create', 'vehicle:edit',
  'item:view',
];

/** Cermin permissionsFromRoleRecord() di server: hak ini selalu dimiliki role Teknisi. */
export function forcedRolePermissions(code: string, name: string): Permission[] {
  const lower = name.trim().toLowerCase();
  return code.trim().toUpperCase() === 'TKN' || lower.includes('teknisi') || lower.includes('technician') ? TECHNICIAN_PERMISSIONS : [];
}

const ADMIN_CABANG_PERMISSIONS: Permission[] = ['dashboard:view', 'ai:view', 'wo:view', 'wo:create', 'wo:edit', 'invoice:view', 'invoice:create', 'invoice:edit',
      'payment:view', 'payment:create', 'payment:edit', 'cash:deposit', 'customer:view', 'customer:create', 'customer:edit',
      'vehicle:view', 'vehicle:create', 'vehicle:edit', 'item:view', 'item:create', 'item:edit',
      'receipt:view', 'receipt:create', 'receipt:edit', 'request:view', 'request:create', 'request:edit',
      'purchase:view', 'purchase:create', 'item_usage:view', 'item_usage:create', 'item_usage:edit',
      'stock_opname:view', 'stock_opname:create', 'stock_opname:count',
      'report:workorders', 'report:sales', 'report:inventory', 'report:stock_card', 'report:stock_movements'];

export const ROLE_TEMPLATES: Array<{ name: string; permissions: Permission[] }> = [
  {
    name: 'Kasir',
    permissions: ['dashboard:view', 'ai:view', 'wo:view', 'invoice:view', 'invoice:create', 'invoice:edit', 'payment:view', 'payment:create',
      'customer:view', 'customer:create', 'customer:edit', 'vehicle:view', 'vehicle:create', 'vehicle:edit', 'item:view', 'cash:deposit'],
  },
  { name: 'Teknisi', permissions: ['dashboard:view', ...TECHNICIAN_PERMISSIONS] },
  { name: 'Admin Cabang', permissions: ADMIN_CABANG_PERMISSIONS },
  {
    name: 'Gudang',
    permissions: ['dashboard:view', 'ai:view', 'item:view', 'item:create', 'item:edit', 'receipt:view', 'receipt:create', 'receipt:edit',
      'request:view', 'request:create', 'request:edit', 'item_usage:view', 'item_usage:create', 'item_usage:edit',
      'stock_opname:view', 'stock_opname:create', 'stock_opname:count',
      'report:inventory', 'report:stock_card', 'report:stock_movements', 'report:stock_opname'],
  },
  {
    name: 'Keuangan',
    permissions: ['dashboard:view', 'ai:view', 'invoice:view', 'payment:view', 'payment:create', 'payment:edit', 'purchase:view', 'purchase:pay',
      'customer:view', 'cash:deposit', 'report:workorders', 'report:sales', 'report:purchases', 'report:financial'],
  },
  {
    name: 'Supervisor',
    permissions: [...ADMIN_CABANG_PERMISSIONS, 'purchase:edit', 'request:order', 'item_usage:post', 'item_usage:cancel', 'stock_opname:post',
      'report:purchases', 'report:stock_opname', 'report:performance'],
  },
];

export const PERMISSION_GROUPS: Array<{ name: string; modules: string[] }> = [
  { name: 'Umum', modules: ['dashboard', 'ai'] },
  // Urutan dan nama mengikuti kelompok menu aplikasi.
  { name: 'Servis Order', modules: ['wo', 'invoice', 'payment', 'customer', 'vehicle'] },
  { name: 'Pembelian', modules: ['supplier', 'receipt', 'purchase'] },
  { name: 'Persediaan', modules: ['item', 'item_usage', 'request', 'stock_opname', 'stock_adjustment'] },
  { name: 'Kas & Bank', modules: ['cash'] },
  { name: 'Daftar Laporan', modules: ['report'] },
  { name: 'Pengaturan', modules: ['user', 'role', 'branch', 'settings'] },
];
