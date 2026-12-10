import { useMemo, useState } from 'react';
import { FolderTree, Plus, Edit, Trash2, X, Save, AlertTriangle, CheckCircle2, List, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { ItemCategory } from '../types';
import DocumentTabBar from '../components/DocumentTabBar';
import { InventoryListToolbar } from '../components/InventoryList';
import useAccurateDialogs from '../hooks/useAccurateDialogs';

const emptyForm = { code: '', name: '', type: 'Semua' as ItemCategory['type'], description: '', isActive: true };

export default function Categories() {
  const { data, addItemCategory, updateItemCategory, deleteItemCategory, hasPermission, refreshData } = useApp();
  const { askAccurateConfirmation, accurateDialogs } = useAccurateDialogs();
  const [search, setSearch] = useState('');
  const [filterActive, setFilterActive] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<ItemCategory | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [msg, setMsg] = useState('');

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return data.itemCategories.filter(c => {
      const activeMatch = filterActive === 'all' || (filterActive === 'active' ? c.isActive : !c.isActive);
      const searchMatch = c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q);
      return activeMatch && searchMatch;
    });
  }, [data.itemCategories, search, filterActive]);

  const nextCode = () => {
    const max = data.itemCategories.reduce((m, c) => {
      const n = parseInt(c.code.replace(/\D/g, '')) || 0;
      return n > m ? n : m;
    }, 0);
    return `KAT-${String(max + 1).padStart(3, '0')}`;
  };

  const itemCount = (catId: string) => data.items.filter(i => i.categoryId === catId).length;

  const openModal = (cat?: ItemCategory) => {
    if (cat) {
      setEditing(cat);
      setForm({ code: cat.code, name: cat.name, type: 'Semua', description: cat.description, isActive: cat.isActive });
    } else {
      setEditing(null);
      setForm({ ...emptyForm, code: nextCode() });
    }
    setShowModal(true);
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const code = form.code.trim().toUpperCase();
    const name = form.name.trim();

    if (!code || !name) { window.alert('Kode dan Nama wajib diisi.'); return; }

    const dupCode = data.itemCategories.find(c => c.code.trim().toUpperCase() === code && c.id !== editing?.id);
    if (dupCode) { window.alert(`Kode "${code}" sudah dipakai oleh kategori "${dupCode.name}".`); return; }

    const dupName = data.itemCategories.find(c => c.name.trim().toLowerCase() === name.toLowerCase() && c.id !== editing?.id);
    if (dupName) { window.alert(`Nama "${name}" sudah ada (kode ${dupName.code}).`); return; }

    const payload: ItemCategory = { id: editing?.id || Date.now().toString(), ...form, type: 'Semua', code, name };
    if (editing) { updateItemCategory(editing.id, payload); setMsg(`Kategori "${name}" diperbarui.`); }
    else { addItemCategory(payload); setMsg(`Kategori "${name}" ditambahkan.`); }

    setTimeout(() => setMsg(''), 3000);
    setShowModal(false);
  };

  const remove = async (cat: ItemCategory) => {
    const used = data.items.filter(i => i.categoryId === cat.id);
    if (used.length > 0) {
      const names = used.slice(0, 5).map(i => `• ${i.code} - ${i.name}`).join('\n');
      window.alert(
        `Kategori "${cat.name}" tidak bisa dihapus.\n\nMasih dipakai oleh ${used.length} barang/jasa:\n${names}` +
        (used.length > 5 ? `\n… dan ${used.length - 5} lainnya` : '') +
        `\n\nPindahkan item ke kategori lain terlebih dahulu.`
      );
      return;
    }
    if (await askAccurateConfirmation({ title: 'Konfirmasi Penghapusan', message: `Hapus kategori "${cat.name}" (${cat.code})?`, confirmLabel: 'Hapus', destructive: true })) {
      deleteItemCategory(cat.id);
      setMsg(`Kategori "${cat.name}" dihapus.`);
      setTimeout(() => setMsg(''), 3000);
    }
  };

  return (
    <div className="app-module-page inventory-list-page">
      {accurateDialogs}
      <DocumentTabBar label="Tab Daftar Kategori" activeKey="list"><div aria-current="page" className="app-child-list-tab" title="Daftar Kategori"><List size={20} /></div></DocumentTabBar>
      <section className="app-fill-stack space-y-3">
      <InventoryListToolbar name="Kategori" search={search} onSearch={setSearch} placeholder="Cari kode, nama, atau keterangan…"
        count={filtered.length} filterCount={filterActive !== 'all' ? 1 : 0} clearFilters={() => setFilterActive('all')}
        primaryFilters={<div className="item-master-primary-filters">
          <label>Status
            <select aria-label="Status kategori" value={filterActive} onChange={e => setFilterActive(e.target.value)}>
              <option value="all">Semua Status</option>
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
            </select>
          </label>
        </div>}
        filters={null}
        actions={<>
          {hasPermission('item:create') && <button type="button" className="stock-movement-tool-button" onClick={() => openModal()} title="Kategori Baru" aria-label="Kategori Baru"><Plus size={20} /></button>}
          <button type="button" className="stock-movement-tool-button" onClick={() => void refreshData()} title="Muat ulang daftar" aria-label="Muat ulang daftar"><RefreshCw size={18} /></button>
        </>} />

      {msg && (
        <div className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm font-medium text-green-800">
          <CheckCircle2 className="h-5 w-5" /> {msg}
        </div>
      )}

      {/* Table */}
      <div className="app-table-scroll app-table-scroll--fill overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full">
          <thead className="bg-blue-900 text-white">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase">Kode</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase">Kategori</th>
              <th className="px-4 py-3 text-center text-xs font-medium uppercase">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {filtered.length === 0 ? (
              <tr><td colSpan={3} className="px-6 py-12 text-center text-gray-500">
                <FolderTree className="mx-auto mb-3 h-12 w-12 text-gray-300" />
                <p className="font-medium">Belum ada kategori</p>
              </td></tr>
            ) : filtered.map(cat => {
              const count = itemCount(cat.id);
              return (
                <tr key={cat.id} className="transition-colors hover:bg-blue-50/50">
                  <td className="px-4 py-3 font-mono text-sm font-medium text-blue-700">{cat.code}</td>
                  <td className="px-4 py-3 text-sm font-semibold text-gray-900">{cat.name} <span className="font-normal text-gray-500">({count})</span></td>
                  <td className="px-4 py-3">
                    <div className="flex justify-center gap-2">
                      {hasPermission('item:edit') && (
                        <button onClick={() => openModal(cat)} className="rounded-lg p-1.5 text-blue-600 hover:bg-blue-100" title="Edit"><Edit className="h-4 w-4" /></button>
                      )}
                      {hasPermission('item:delete') && (
                        <button
                          onClick={() => remove(cat)}
                          className={`rounded-lg p-1.5 ${count > 0 ? 'cursor-not-allowed text-gray-300' : 'text-red-600 hover:bg-red-100'}`}
                          title={count > 0 ? `Dipakai ${count} item` : 'Hapus'}
                        ><Trash2 className="h-4 w-4" /></button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </section>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between rounded-t-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-4 text-white">
              <div className="flex items-center gap-2">
                <FolderTree className="h-5 w-5" />
                <h3 className="text-lg font-bold">{editing ? 'Edit Kategori' : 'Kategori Baru'}</h3>
              </div>
              <button onClick={() => setShowModal(false)} className="rounded-lg p-2 hover:bg-white/20"><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={save} className="space-y-4 p-6">
              <div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Kode <span className="text-red-500">*</span></label>
                  <input required value={form.code} onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })} className="w-full rounded-lg border border-gray-300 px-4 py-2.5 font-mono uppercase outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
                  <p className="mt-1 text-[11px] text-gray-500">Harus unik</p>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Nama Kategori <span className="text-red-500">*</span></label>
                <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Mis: Sparepart AC" className="w-full rounded-lg border border-gray-300 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
                <p className="mt-1 text-[11px] text-gray-500">Harus unik</p>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Keterangan</label>
                <textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} rows={2} className="w-full resize-none rounded-lg border border-gray-300 px-4 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500" />
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={form.isActive} onChange={e => setForm({ ...form, isActive: e.target.checked })} className="h-4 w-4 rounded text-blue-600" />
                Aktif
              </label>

              {editing && itemCount(editing.id) > 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <span>Kategori ini dipakai <strong>{itemCount(editing.id)} barang/jasa</strong>. Perubahan nama akan ikut terlihat di item tersebut.</span>
                </div>
              )}

              <div className="flex justify-end gap-3 border-t border-gray-200 pt-4">
                <button type="button" onClick={() => setShowModal(false)} className="rounded-lg border border-gray-300 px-5 py-2.5 font-medium text-gray-700 hover:bg-gray-50">Batal</button>
                <button type="submit" className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 font-medium text-white hover:bg-blue-700"><Save className="h-4 w-4" /> Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
