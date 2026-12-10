import type { Item, ItemVehicleCompatibility, Warehouse, WarehouseStock } from '../types';
import { cleanPackageLabel } from './documentLines';

/**
 * Informasi Master Barang & Jasa untuk satu baris WO (editor rincian, tab
 * Info lainnya). Semua angka adalah data master saat ini, bukan data baris WO.
 */
export type ServiceLineMasterDetails = {
  masterName: string;
  unit: string;
  /** Cabang punya ringkasan stok di master atau punya gudang aktif. */
  hasBranchStock: boolean;
  stock?: number;
  sellableStock?: number;
  warehouseLabel: string;
  compatibilities: ItemVehicleCompatibility[];
};

type MasterLike = Pick<Item, 'name' | 'type' | 'unit'> & Partial<Pick<Item, 'id' | 'branchStocks' | 'vehicleCompatibilities'>>;
type WarehouseLike = Pick<Warehouse, 'id' | 'branchId' | 'isActive' | 'isSellable'> & Partial<Pick<Warehouse, 'isSystem'>>;
type StockLike = Pick<WarehouseStock, 'itemId' | 'warehouseId' | 'quantity'> & Partial<Pick<WarehouseStock, 'reservedQuantity'>>;

export type ServiceLineMasterInput = {
  lineName: string;
  master?: MasterLike;
  /** Master tiap baris isi paket historis yang tersimpan pada WO. */
  memberMasters: Array<Pick<Item, 'vehicleCompatibilities'> | undefined>;
  branchId: string;
  warehouses: WarehouseLike[];
  warehouseStocks: StockLike[];
  /** Kunci unik baris kecocokan (dipakai untuk membuang duplikat). */
  compatibilityKey: (row: ItemVehicleCompatibility) => string;
};

const defaultUnit = (type: Item['type']) => (type === 'Jasa' ? 'JASA' : type === 'Group' ? 'PAKET' : 'PCS');

const warehouseLabelFor = (master?: MasterLike) => {
  if (!master) return 'Data master tidak tersedia';
  if (master.type === 'Persediaan') return 'Dipilih saat membuat faktur';
  if (master.type === 'Group') return 'Per komponen saat membuat faktur';
  return 'Tidak menggunakan stok';
};

export function describeServiceLineMaster(input: ServiceLineMasterInput): ServiceLineMasterDetails {
  const { master, branchId } = input;
  const branchStock = master?.branchStocks?.[branchId];
  const branchWarehouses = input.warehouses.filter(warehouse => warehouse.branchId === branchId && warehouse.isActive && !warehouse.isSystem);
  const branchWarehouseIds = new Set(branchWarehouses.map(warehouse => warehouse.id));
  const sellableWarehouseIds = new Set(branchWarehouses.filter(warehouse => warehouse.isSellable).map(warehouse => warehouse.id));
  const itemStocks = master
    ? input.warehouseStocks.filter(stock => stock.itemId === master.id && branchWarehouseIds.has(stock.warehouseId))
    : [];
  const hasWarehouses = branchWarehouses.length > 0;

  const directCompatibilities = master?.vehicleCompatibilities || [];
  const packageCompatibilities = input.memberMasters.flatMap(member => member?.vehicleCompatibilities || []);
  const compatibilities = [...new Map(
    (directCompatibilities.length ? directCompatibilities : packageCompatibilities).map(row => [input.compatibilityKey(row), row]),
  ).values()];

  return {
    masterName: cleanPackageLabel(master?.name?.trim() || input.lineName.replace(/^\s*-\s*/, '').trim()),
    unit: master ? (master.unit?.trim() || defaultUnit(master.type)) : '—',
    hasBranchStock: Boolean(branchStock || hasWarehouses),
    stock: branchStock?.stock ?? (hasWarehouses ? itemStocks.reduce((sum, stock) => sum + stock.quantity, 0) : undefined),
    sellableStock: hasWarehouses
      ? itemStocks
        .filter(stock => sellableWarehouseIds.has(stock.warehouseId))
        .reduce((sum, stock) => sum + stock.quantity - (Number(stock.reservedQuantity) || 0), 0)
      : branchStock?.sellableStock,
    warehouseLabel: warehouseLabelFor(master),
    compatibilities,
  };
}
