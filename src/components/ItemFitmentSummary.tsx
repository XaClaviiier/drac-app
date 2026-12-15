import type { ReactNode } from 'react';
import type { Item, ItemSubstitute, ItemVehicleCompatibility } from '../types';
import { groupTwinRows, isUniversalCompatibility, type VehicleCatalogBrandOption } from '../lib/vehicleCompatibilityEditing';
import { vehicleCompatibilityDetails } from './VehicleCompatibilityPicker';

type Props = {
  items: Item[];
  catalog: VehicleCatalogBrandOption[];
  /** Null untuk Jasa dan Group, yang tidak punya part pengganti. */
  substitutes: ItemSubstitute[] | null;
  vehicles: ItemVehicleCompatibility[];
  onEditSubstitutes: () => void;
  onEditVehicles: () => void;
  /** Isian Merek Kendaraan, disatukan dalam kotak yang sama dengan daftar kendaraan. */
  brandField?: ReactNode;
  /** HP, form ringkas: tampilkan isian Merek Kendaraan saja. */
  brandOnlyOnPhone?: boolean;
};

const fitLabels: Record<ItemSubstitute['fitType'], [string, string]> = {
  Exact: ['Sama persis', 'bg-emerald-100 text-emerald-700'],
  Modify: ['Perlu penyesuaian', 'bg-amber-100 text-amber-800'],
  Unchecked: ['Perlu verifikasi', 'bg-slate-100 text-slate-700'],
};

const headingClass = 'mb-3 flex items-baseline justify-between gap-3 border-b border-slate-300 pb-2';
const badgeClass = 'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold';
const listClass = 'max-h-72 divide-y divide-slate-200 overflow-y-auto rounded border border-slate-300 text-sm';

export default function ItemFitmentSummary({ items, catalog, substitutes, vehicles, onEditSubstitutes, onEditVehicles, brandField, brandOnlyOnPhone }: Props) {
  const rest = brandOnlyOnPhone ? 'max-sm:hidden' : '';
  const itemById = new Map(items.map(item => [item.id, item]));
  const fitting = vehicles.filter(row => row.fitmentStatus !== 'Rejected');
  const groups = groupTwinRows(fitting, catalog);
  const editButton = (onClick: () => void, label: string) => <button type="button" onClick={onClick} aria-label={label} className="shrink-0 text-sm font-semibold text-blue-700 hover:underline">Kelola</button>;
  const emptyAction = (onClick: () => void, text: string, action: string) => <p className="text-sm text-slate-500">{text} <button type="button" onClick={onClick} className="font-semibold text-blue-700 hover:underline">{action}</button></p>;

  return <>
    {substitutes && <div className={`${rest} mb-6`}>
      <div className={headingClass}><h4 className="text-lg font-medium text-blue-600">Part Pengganti</h4>{editButton(onEditSubstitutes, 'Kelola part pengganti')}</div>
      {substitutes.length ? <ul className={listClass}>{substitutes.map(row => {
        const item = row.substituteItemId ? itemById.get(row.substituteItemId) : undefined;
        const [label, tone] = fitLabels[row.fitType];
        return <li key={row.substituteItemId || row.partNumber} className="flex items-start justify-between gap-3 px-3 py-2">
          <div className="min-w-0">
            <p className="text-slate-800"><span className="mr-2 font-mono text-xs text-blue-700">{item?.code || row.partNumber}</span>{item?.name || <span className="text-slate-500">Belum ada di master barang</span>}</p>
            {row.notes && <p className="text-xs text-slate-600">{row.notes}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {item && <span className="text-xs tabular-nums text-slate-600">Stok {item.stock}</span>}
            <span className={`${badgeClass} ${tone}`}>{label}</span>
          </div>
        </li>;
      })}</ul> : emptyAction(onEditSubstitutes, 'Belum ada part pengganti.', '+ Tambah part pengganti')}
    </div>}
    <div>
      <div className={`${rest} ${headingClass}`}><h4 className="text-lg font-medium text-blue-600">Kendaraan yang Cocok</h4>{editButton(onEditVehicles, 'Kelola kendaraan yang cocok')}</div>
      <div className={brandField ? 'rounded border border-slate-300' : undefined}>
      {brandField && <div className="rounded-t border-b border-slate-200 bg-slate-50 p-3">{brandField}</div>}
      <div className={rest}>{groups.length ? <ul className={brandField ? 'max-h-72 divide-y divide-slate-200 overflow-y-auto text-sm' : listClass}>{groups.map(group => {
        const row = fitting[group[0]];
        const name = isUniversalCompatibility(row) ? 'Semua mobil' : group.map(i => `${fitting[i].brandName || 'Semua merek'} ${fitting[i].modelName || 'Semua model'}`).join(' / ');
        const details = vehicleCompatibilityDetails(row);
        const verified = row.fitmentStatus === 'Verified';
        return <li key={group[0]} className="flex items-start justify-between gap-3 px-3 py-2">
          <p className="min-w-0"><b className="font-semibold text-slate-800">{name}</b>{details && <span className="text-slate-600"> · {details}</span>}</p>
          <span className={`${badgeClass} ${verified ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>{verified ? 'Terverifikasi' : 'Perlu Verifikasi'}</span>
        </li>;
      })}</ul> : <div className={brandField ? 'px-3 py-2' : undefined}>{emptyAction(onEditVehicles, 'Belum ada data kendaraan.', '+ Tambah kendaraan')}</div>}</div>
      </div>
    </div>
  </>;
}
