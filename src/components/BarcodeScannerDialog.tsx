import { useEffect, useRef, useState } from 'react';
import { Keyboard, X } from 'lucide-react';

type Props = {
  /** `source` membedakan hasil kamera dari ketikan manual (hanya kamera yang berbunyi). */
  onDetected: (text: string, source: 'camera' | 'manual') => void;
  /** Pesan hasil scan sebelumnya (mis. barcode belum terdaftar); kamera tetap terbuka untuk scan lagi. */
  notice?: string;
  onRetryNotice?: () => void;
  onSearchNotice?: () => void;
  onClose: () => void;
};

/** Scan barcode lewat kamera belakang HP. Library dimuat hanya saat dialog dibuka. */
export default function BarcodeScannerDialog({ onDetected, onClose, notice, onRetryNotice, onSearchNotice }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const detectedRef = useRef(onDetected);
  const [status, setStatus] = useState<'starting' | 'scanning' | 'error'>('starting');
  const [message, setMessage] = useState('');
  const [manual, setManual] = useState('');
  detectedRef.current = onDetected;

  useEffect(() => {
    let stopped = false;
    let controls: { stop: () => void } | null = null;
    let nativeTimer: number | undefined;
    const finish = (text: string) => {
      if (stopped) return;
      stopped = true;
      window.clearInterval(nativeTimer);
      controls?.stop();
      detectedRef.current(text, 'camera');
    };

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('error');
        setMessage('Kamera tidak tersedia. Buka aplikasi lewat https atau ketik barcode di bawah.');
        return;
      }
      try {
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
          import('@zxing/browser'),
          import('@zxing/library'),
        ]);
        // TRY_HARDER: label kardus punya barcode rapat dan tipis (Code 128) yang gagal dibaca mode cepat.
        const hints = new Map<import("@zxing/library").DecodeHintType, unknown>([
          [DecodeHintType.POSSIBLE_FORMATS, [
            BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E,
            BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.ITF, BarcodeFormat.QR_CODE,
          ]],
          [DecodeHintType.TRY_HARDER, true],
        ]);
        const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
        const started = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false },
          videoRef.current ?? undefined,
          result => { if (result) finish(result.getText()); },
        );
        if (stopped) { started.stop(); return; }
        controls = started;
        const video = videoRef.current;
        // Fokus otomatis terus-menerus membantu barcode kecil; diabaikan bila kamera tidak mendukung.
        const track = (video?.srcObject as MediaStream | null)?.getVideoTracks()[0];
        void track?.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => undefined);
        // Chrome Android punya pembaca barcode bawaan yang jauh lebih tangguh; jalan berdampingan dengan zxing.
        const Native = (window as unknown as { BarcodeDetector?: new (options: { formats: string[] }) => { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
        if (Native && video) {
          const detector = new Native({ formats: ['code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf', 'qr_code'] });
          let busy = false;
          nativeTimer = window.setInterval(async () => {
            if (busy || stopped || video.readyState < 2) return;
            busy = true;
            try { const found = await detector.detect(video); if (found[0]?.rawValue) finish(found[0].rawValue); } catch { /* frame gagal, coba lagi */ }
            busy = false;
          }, 150);
        }
        setStatus('scanning');
      } catch (error) {
        if (stopped) return;
        const denied = error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError');
        setStatus('error');
        setMessage(denied
          ? 'Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser, atau ketik barcode di bawah.'
          : 'Kamera tidak bisa dibuka. Ketik barcode di bawah.');
      }
    };

    void start();
    return () => { stopped = true; window.clearInterval(nativeTimer); controls?.stop(); };
  }, []);

  const submitManual = (event: React.FormEvent) => {
    event.preventDefault();
    if (manual.trim()) onDetected(manual.trim(), 'manual');
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Scan barcode" className="fixed inset-0 z-[80] flex flex-col bg-black">
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <h2 className="text-base font-semibold">Scan Barcode</h2>
        <button type="button" onClick={onClose} aria-label="Tutup scan" className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10"><X size={22} /></button>
      </div>
      <div className="relative min-h-0 flex-1">
        <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
        {status !== 'error' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-40 w-[80%] max-w-sm rounded-lg border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
          </div>
        )}
        {status === 'starting' && <p className="absolute inset-x-0 top-6 text-center text-sm text-white">Membuka kamera…</p>}
        {notice && <div role="status" className="absolute inset-x-4 top-4 rounded-lg bg-white p-3 shadow-lg"><p className="text-sm font-semibold text-slate-900">Barcode belum terdaftar</p><p className="mt-0.5 break-all font-mono text-xs text-slate-600">{notice}</p><div className="mt-2 flex flex-wrap items-center justify-end gap-2">{onRetryNotice && <button type="button" onClick={onRetryNotice} className="h-9 rounded bg-blue-600 px-3 text-sm font-semibold text-white">Scan lagi</button>}{onSearchNotice && <button type="button" onClick={onSearchNotice} className="h-9 rounded border border-blue-600 px-3 text-sm font-semibold text-blue-600">Cari di daftar</button>}</div></div>}
        {status === 'scanning' && <p className="absolute inset-x-0 bottom-6 text-center text-sm text-white">Arahkan barcode ke dalam kotak</p>}
        {status === 'error' && <p role="alert" className="absolute inset-x-4 top-6 rounded bg-white p-3 text-sm text-slate-800">{message}</p>}
      </div>
      <form onSubmit={submitManual} className="flex gap-2 bg-white p-3">
        <input value={manual} onChange={event => setManual(event.target.value)} inputMode="text" autoComplete="off" placeholder="Atau ketik barcode / kode barang" aria-label="Ketik barcode" className="h-11 min-w-0 flex-1 rounded border border-slate-300 px-3 font-mono text-sm outline-none focus:border-blue-500" />
        <button type="submit" disabled={!manual.trim()} className="flex h-11 items-center gap-1.5 rounded bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-50"><Keyboard size={16} />Cari</button>
      </form>
    </div>
  );
}
