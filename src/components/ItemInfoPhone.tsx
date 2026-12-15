import { History, Pencil } from 'lucide-react';
import type { Item, ItemVehicleCompatibility } from '../types';
import { groupTwinRows, isUniversalCompatibility, type VehicleCatalogBrandOption } from '../lib/vehicleCompatibilityEditing';
import { vehicleCompatibilityDetails } from './VehicleCompatibilityPicker';

type WarehouseRow = { warehouse: { id: string; name: string }; quantity: number; available: number };

type Props = {
  item: Item;
  brandName?: string;
  warehouses: WarehouseRow[];
  vehicles: ItemVehicleCompatibility[];
  catalog: VehicleCatalogBrandOption[];
  /** Kosong = pengguna tidak boleh mengubah barang. */
  onEdit?: () => void;
  onHistory: () => void;
};

const Field = ({ label, value, end }: { label: string; value: string; end?: boolean }) => (
  <div className={end ? 'text-right' : undefined}>
    <dt className="text-xs text-slate-500">{label}</dt>
    <dd className="mt-0.5 break-words text-sm font-medium text-slate-900">{value}</dd>
  </div>
);

/** HP: rincian barang baca saja; form baru terbuka lewat tombol Ubah. */
export default function ItemInfoPhone({ item, brandName, warehouses, vehicles, catalog, onEdit, onHistory }: Props) {
  const fitting = vehicles.filter(row => row.fitmentStatus !== 'Rejected');
  const groups = groupTwinRows(fitting, catalog);
  const stocked = item.type !== 'Jasa' && item.type !== 'Group';
  const total = warehouses.reduce((sum, row) => sum + row.quantity, 0);
  const available = warehouses.reduce((sum, row) => sum + row.available, 0);

  return (
    <div className="space-y-2 bg-slate-100 pb-20 sm:hidden">
      <section className="bg-white p-4">
        <h3 className="break-words text-base font-semibold text-slate-900">{item.name}</h3>
        <p className="mt-0.5 font-mono text-xs text-slate-500">{item.code}{item.barcode ? ` · ${item.barcode}` : ''}</p>
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-slate-200 pt-4">
          <Field label="Jenis Barang" value={item.type} />
          <Field label="Kategori" value={item.categoryName || '-'} end />
          <Field label="Merek" value={brandName || item.brand || '-'} />
          <Field label="Satuan" value={item.unit} end />
          <Field label="Harga Jual" value={`Rp ${item.sellingPrice.toLocaleString('id-ID')}`} />
          {stocked && <Field label="Total Stok" value={`${total} ${item.unit}`} end />}
        </dl>
        {stocked && available !== total && <p className="mt-2 text-right text-xs text-slate-600">Dapat dijual {available} {item.unit}</p>}
      </section>

      {stocked && <section className="bg-white p-4">
        <h4 className="mb-2 text-sm font-semibold text-slate-900">Stok per Gudang</h4>
        {warehouses.length ? <ul className="divide-y divide-slate-100 text-sm">
          {warehouses.map(row => <li key={row.warehouse.id} className="flex justify-between gap-3 py-2">
            <span className="min-w-0 break-words text-slate-700">{row.warehouse.name}</span>
            <span className={`shrink-0 font-medium tabular-nums ${row.quantity < 0 ? 'text-red-600' : 'text-slate-900'}`}>{row.quantity} {item.unit}</span>
          </li>)}
        </ul> : <p className="text-sm text-slate-500">Belum ada gudang aktif.</p>}
      </section>}

      {stocked && <section className="bg-white p-4">
        <h4 className="mb-2 text-sm font-semibold text-slate-900">Mobil yang Memakai</h4>
        {groups.length ? <ul className="divide-y divide-slate-100 text-sm">
          {groups.map(group => {
            const row = fitting[group[0]];
            const name = isUniversalCompatibility(row) ? 'Semua mobil' : group.map(i => `${fitting[i].brandName || 'Semua merek'} ${fitting[i].modelName || 'Semua model'}`).join(' / ');
            const details = vehicleCompatibilityDetails(row);
            return <li key={group[0]} className="py-2"><p className="break-words font-medium text-slate-900">{name}</p>{details && <p className="text-xs text-slate-600">{details}</p>}{row.fitmentStatus !== 'Verified' && <p className="text-xs text-amber-700">Perlu verifikasi</p>}</li>;
          })}
        </ul> : <p className="text-sm text-slate-500">Belum ada data mobil.</p>}
      </section>}

      <div className="fixed inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md gap-2 rounded-lg border border-slate-300 bg-white p-2 shadow-lg">
        <button type="button" onClick={onHistory} className="flex h-11 flex-1 items-center justify-center gap-2 rounded border border-slate-300 bg-white text-sm font-semibold text-slate-700">
          <History className="h-4 w-4" />Riwayat
        </button>
        {onEdit && <button type="button" onClick={onEdit} className="flex h-11 flex-1 items-center justify-center gap-2 rounded bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700">
          <Pencil className="h-4 w-4" />Ubah
        </button>}
      </div>
    </div>
  );
}
