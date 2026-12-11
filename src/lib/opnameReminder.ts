// Pengingat opname bulanan: gudang mana yang belum punya Stok Opname
// terapan untuk bulan lalu. Hanya peringatan; tidak memblokir transaksi.

export type ReminderWarehouse = { id: string; name: string };
export type ReminderDocument = { id: string; warehouseId: string; endDate: string; entryMode: string; result?: { status?: string } };
export type MissingOpname = { warehouseId: string; warehouseName: string; draftId: string | null };

/** Bulan lalu dari tanggal lokal `YYYY-MM-DD`: kunci `YYYY-MM` dan tanggal terakhirnya. */
export function previousOpnameMonth(today: string): { month: string; lastDate: string } {
  const [year, month] = today.split('-').map(Number);
  const last = new Date(Date.UTC(year, month - 1, 0));
  const lastDate = last.toISOString().slice(0, 10);
  return { month: lastDate.slice(0, 7), lastDate };
}

/**
 * Gudang tanpa Stok Opname terapan (Posted) pada bulan `month` (`YYYY-MM`).
 * Dokumen Lama dua tahap ikut dihitung; draf hanya ditawarkan untuk opname satu langkah.
 */
export function warehousesMissingOpname(warehouses: ReminderWarehouse[], documents: ReminderDocument[], month: string): MissingOpname[] {
  const inMonth = documents.filter(doc => doc.endDate.startsWith(`${month}-`));
  return warehouses
    .filter(warehouse => !inMonth.some(doc => doc.warehouseId === warehouse.id && doc.result?.status === 'Posted'))
    .map(warehouse => ({
      warehouseId: warehouse.id,
      warehouseName: warehouse.name,
      draftId: inMonth.find(doc => doc.entryMode === 'simple' && doc.warehouseId === warehouse.id && doc.result?.status === 'Draft')?.id ?? null,
    }));
}
