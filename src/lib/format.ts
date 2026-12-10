/**
 * Helper tampilan yang sebelumnya disalin per halaman (WorkOrders, SalesInvoice,
 * VehicleRegister). Isinya sama persis dengan salinan lama.
 * Catatan: formatPlateNumber sengaja belum disatukan; ketiga salinannya berbeda
 * perilaku dan aturan tunggalnya masih menunggu keputusan produk.
 */

export const formatPaymentInput = (value: number) => value ? value.toLocaleString('id-ID') : '';

export const parsePaymentInput = (value: string) => Number(value.replace(/\D/g, '')) || 0;

export const localTimeKey = (date = new Date()) =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

export const formatAuditTime = (value?: string) => {
  if (!value) return '-';
  const parsed = new Date(value.includes('T') ? value : value.replace(' ', 'T'));
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(parsed);
};

export const formatBusinessDate = (value?: string) => {
  if (!value) return '-';
  const parsed = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(parsed);
};
