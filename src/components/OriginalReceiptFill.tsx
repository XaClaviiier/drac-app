import { useState, type FormEvent, type MouseEvent } from 'react';
import { ORIGINAL_RECEIPT_MISSING_LABEL } from '../lib/originalReceipt';

interface OriginalReceiptFillProps {
  /** Menyimpan nomor. Melempar Error bila ditolak (mis. nomor sudah dipakai); pesannya ditampilkan di sini. */
  onSave?: (manualReceiptNumber: string) => Promise<void>;
  className?: string;
}

/**
 * Peringatan "Nota asli belum diisi" yang bisa langsung diisi di tempat.
 * Tanpa onSave (pengguna tidak punya hak edit faktur) hanya menampilkan peringatan.
 */
export default function OriginalReceiptFill({ onSave, className = '' }: OriginalReceiptFillProps) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!onSave) return <span className={`block font-semibold text-amber-700 ${className}`}>{ORIGINAL_RECEIPT_MISSING_LABEL}</span>;

  // Baris daftar bisa diklik; isian ini tidak boleh ikut membuka dokumen.
  const stop = (event: MouseEvent) => event.stopPropagation();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const number = value.trim();
    if (!number) { setError('Isi nomor dari nota fisik.'); return; }
    setSaving(true);
    setError('');
    try {
      await onSave(number);
      setOpen(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Gagal menyimpan nomor nota fisik.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return <button type="button" onClick={event => { stop(event); setOpen(true); }}
      className={`block text-left font-semibold text-amber-700 underline decoration-dotted underline-offset-2 hover:text-amber-800 ${className}`}>
      {ORIGINAL_RECEIPT_MISSING_LABEL} · Isi
    </button>;
  }

  return <form onSubmit={submit} onClick={stop} className={`block ${className}`}>
    <span className="flex items-center gap-1">
      <input autoFocus value={value} maxLength={50} disabled={saving} aria-label="No. Nota Fisik" aria-invalid={Boolean(error)}
        onChange={event => { setValue(event.target.value.toUpperCase()); setError(''); }}
        onKeyDown={event => { if (event.key === 'Escape') { setOpen(false); setError(''); } }}
        placeholder="No. nota fisik" className="app-field h-7 w-32 min-w-0 px-2 text-xs font-semibold uppercase" />
      <button type="submit" disabled={saving || !value.trim()} className="h-7 rounded bg-blue-600 px-2 text-xs font-semibold text-white disabled:opacity-50">
        {saving ? 'Menyimpan…' : 'Simpan'}
      </button>
      <button type="button" disabled={saving} onClick={() => { setOpen(false); setError(''); }} className="h-7 rounded px-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100">Batal</button>
    </span>
    {error && <span role="alert" className="mt-0.5 block text-[11px] font-medium text-red-600">{error}</span>}
  </form>;
}
