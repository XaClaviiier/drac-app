// Teks tampilan status dokumen. Nilai di database tetap 'Draft'; pengguna melihat ejaan KBBI "Draf".
export function statusText(status: string | null | undefined): string {
  return status === 'Draft' ? 'Draf' : status ?? '';
}
