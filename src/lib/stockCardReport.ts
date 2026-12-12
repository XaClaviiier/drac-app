import { movementLabels, reportDate, reportNumber, type StockCardReportData, type StockCardRow } from './inventoryReports';

export const stockCardDirections = [['ALL', 'Masuk & Keluar'], ['IN', 'Hanya Masuk'], ['OUT', 'Hanya Keluar']] as const;

export const stockCardWarehouseLabel = (report: StockCardReportData) => report.warehouse
  ? `${report.warehouse.branchName} · ${report.warehouse.name}` : 'Semua Gudang';

export function filterStockCardRows(rows: StockCardRow[], search: string, direction: string): StockCardRow[] {
  const keyword = search.trim().toLocaleLowerCase('id-ID');
  return rows.filter(row => {
    if (direction === 'IN' && !row.incoming) return false;
    if (direction === 'OUT' && !row.outgoing) return false;
    if (!keyword) return true;
    return [row.referenceNumber, row.id, row.notes, row.warehouseName, row.branchName, movementLabels[row.movementType] || row.movementType]
      .some(value => String(value ?? '').toLocaleLowerCase('id-ID').includes(keyword));
  });
}

export function stockCardCsv(report: StockCardReportData, rows: StockCardRow[]): unknown[][] {
  const all = !report.warehouse;
  return [
    ['Barang', report.item.code, report.item.name], ['Gudang', stockCardWarehouseLabel(report)],
    ['Periode', reportDate(report.dateFrom), reportDate(report.dateTo)], ['Satuan', report.item.unit], [],
    ['Tanggal', 'Nomor Sumber', 'Transaksi', 'Keterangan', ...(all ? ['Gudang'] : []), 'Masuk', 'Keluar', 'Saldo'],
    [reportDate(report.dateFrom), '', 'Saldo Awal', '', ...(all ? [''] : []), '', '', report.opening],
    ...rows.map(row => [reportDate(row.occurredAt || row.createdAt), row.referenceNumber || row.id, movementLabels[row.movementType] || row.movementType, row.notes,
      ...(all ? [`${row.branchName || ''} · ${row.warehouseName || ''}`] : []), row.incoming || 0, row.outgoing || 0, row.balance || 0]),
    [reportDate(report.dateTo), '', 'Saldo Akhir', '', ...(all ? [''] : []), report.incoming, report.outgoing, report.closing],
  ];
}

const escapeHtml = (value: unknown) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');

export function stockCardPrintHtml(report: StockCardReportData, rows: StockCardRow[], company: string): string {
  const all = !report.warehouse;
  const span = all ? 5 : 4;
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Kartu Stok</title><style>
    @page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font:11px Arial,sans-serif;color:#172b3b;margin:0}
    header{text-align:center;margin-bottom:16px}header p{margin:6px 0}h1{color:#9f1239;font-size:23px;margin:6px 0}
    .meta{margin:10px 0}.meta p{margin:3px 0}table{width:100%;border-collapse:collapse}
    th{text-align:left;color:#164e63;border-bottom:1px solid #334155;padding:7px 6px}td{padding:6px;vertical-align:top;overflow-wrap:anywhere;border-bottom:1px solid #e2e8f0}
    thead{display:table-header-group}tr{break-inside:avoid}.number{text-align:right;font-variant-numeric:tabular-nums}.total td{font-weight:bold;border-top:1px solid #334155}
  </style></head><body><header><p>${escapeHtml(company)}</p><h1>Kartu Stok</h1><p>Dari ${escapeHtml(reportDate(report.dateFrom))} s/d ${escapeHtml(reportDate(report.dateTo))}</p></header>
  <div class="meta"><p><b>Barang:</b> ${escapeHtml(report.item.code)} · ${escapeHtml(report.item.name)} (${escapeHtml(report.item.unit)})</p><p><b>Gudang:</b> ${escapeHtml(stockCardWarehouseLabel(report))}</p></div>
  <table><thead><tr><th>Tanggal</th><th>Nomor Sumber</th><th>Transaksi</th><th>Keterangan</th>${all ? '<th>Gudang</th>' : ''}<th class="number">Masuk</th><th class="number">Keluar</th><th class="number">Saldo</th></tr></thead><tbody>
  <tr class="total"><td>${escapeHtml(reportDate(report.dateFrom))}</td><td colspan="${span + 1}">Saldo Awal</td><td class="number">${reportNumber(report.opening)}</td></tr>
  ${rows.map(row => `<tr><td>${escapeHtml(reportDate(row.occurredAt || row.createdAt))}</td><td>${escapeHtml(row.referenceNumber || row.id)}</td><td>${escapeHtml(movementLabels[row.movementType] || row.movementType)}</td><td>${escapeHtml(row.notes || '')}</td>${all ? `<td>${escapeHtml(row.warehouseName)}</td>` : ''}<td class="number">${row.incoming ? reportNumber(row.incoming) : ''}</td><td class="number">${row.outgoing ? reportNumber(row.outgoing) : ''}</td><td class="number">${reportNumber(row.balance || 0)}</td></tr>`).join('')}
  <tr class="total"><td>${escapeHtml(reportDate(report.dateTo))}</td><td colspan="${span - 1}">Saldo Akhir</td><td class="number">${reportNumber(report.incoming)}</td><td class="number">${reportNumber(report.outgoing)}</td><td class="number">${reportNumber(report.closing)}</td></tr>
  </tbody></table></body></html>`;
}
