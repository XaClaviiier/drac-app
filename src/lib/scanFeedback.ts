/**
 * Bunyi dan getar seperti alat scan di kasir: satu bip tinggi saat barang ketemu,
 * dua nada rendah saat barcode terbaca tetapi tidak terdaftar.
 * Suara dibuat dengan Web Audio, tanpa file.
 */
export type ScanResult = 'found' | 'missing';

type Tone = { frequency: number; start: number; duration: number };

export const SCAN_TONES: Record<ScanResult, Tone[]> = {
  found: [{ frequency: 2400, start: 0, duration: 0.09 }],
  missing: [{ frequency: 300, start: 0, duration: 0.14 }, { frequency: 300, start: 0.2, duration: 0.14 }],
};

export const SCAN_VIBRATION: Record<ScanResult, number | number[]> = { found: 60, missing: [90, 70, 90] };

const VOLUME = 0.1;

interface ScanAudio {
  readonly currentTime: number;
  readonly state: string;
  readonly destination: unknown;
  resume(): Promise<void>;
  createOscillator(): {
    type: string;
    frequency: { setValueAtTime(value: number, time: number): unknown };
    connect(node: unknown): unknown;
    start(time: number): void;
    stop(time: number): void;
  };
  createGain(): {
    gain: { setValueAtTime(value: number, time: number): unknown; linearRampToValueAtTime(value: number, time: number): unknown };
    connect(node: unknown): unknown;
  };
}

type Env = { createAudio?: () => ScanAudio | null; vibrate?: (pattern: number | number[]) => unknown };

const schedule = (audio: ScanAudio, tones: Tone[], volume: number) => {
  const now = audio.currentTime + 0.01;
  for (const tone of tones) {
    const start = now + tone.start;
    const end = start + tone.duration;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'square';
    oscillator.frequency.setValueAtTime(tone.frequency, start);
    // Naik dan turun singkat supaya tidak terdengar bunyi klik di awal dan akhir nada.
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.005);
    gain.gain.setValueAtTime(volume, end - 0.01);
    gain.gain.linearRampToValueAtTime(0, end);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(end);
  }
};

export function createScanFeedback(env: Env) {
  let audio: ScanAudio | null = null;
  const ready = () => {
    if (!audio) {
      try { audio = env.createAudio?.() ?? null; } catch { audio = null; }
    }
    if (audio?.state === 'suspended') void audio.resume().catch(() => undefined);
    return audio;
  };
  return {
    /**
     * Panggil dari ketukan pengguna (tombol Scan barcode). Browser, terutama di iPhone,
     * baru mengizinkan suara setelah ada sentuhan; nada senyap ini membuka izinnya.
     */
    unlock() {
      try { const current = ready(); if (current) schedule(current, [{ frequency: 440, start: 0, duration: 0.02 }], 0); } catch { /* scan tetap jalan tanpa suara */ }
    },
    play(result: ScanResult) {
      try { env.vibrate?.(SCAN_VIBRATION[result]); } catch { /* getar tidak didukung, mis. iPhone */ }
      try { const current = ready(); if (current) schedule(current, SCAN_TONES[result], VOLUME); } catch { /* scan tetap jalan tanpa suara */ }
    },
  };
}

const browserAudio = (): ScanAudio | null => {
  const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return Audio ? new Audio() : null;
};

export const scanFeedback = typeof window === 'undefined'
  ? createScanFeedback({})
  : createScanFeedback({ createAudio: browserAudio, vibrate: pattern => navigator.vibrate?.(pattern) });
