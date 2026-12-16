import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const loadTs = async path => {
  const code = transformSync(read(path), { loader: 'ts', format: 'esm', target: 'es2022' }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};

const fakeAudio = () => {
  const tones = [];
  let resumes = 0;
  const audio = {
    currentTime: 5,
    state: 'suspended',
    destination: {},
    resume: async () => { resumes += 1; audio.state = 'running'; },
    createGain: () => {
      const node = { peak: 0, gain: { setValueAtTime: value => { node.peak = Math.max(node.peak, value); }, linearRampToValueAtTime: value => { node.peak = Math.max(node.peak, value); } }, connect: () => undefined };
      return node;
    },
    createOscillator: () => {
      const oscillator = {
        type: 'sine', frequency: { setValueAtTime: value => { oscillator.hz = value; } },
        connect: gain => { oscillator.gainNode = gain; },
        start: time => { oscillator.startAt = time; },
        stop: time => { oscillator.stopAt = time; tones.push(oscillator); },
      };
      return oscillator;
    },
  };
  return { audio, tones, resumes: () => resumes };
};

const audible = tones => tones.filter(tone => tone.gainNode.peak > 0);

test('barang ketemu: satu bip tinggi; tidak terdaftar: dua nada rendah berurutan', async () => {
  const { createScanFeedback } = await loadTs('src/lib/scanFeedback.ts');
  const found = fakeAudio();
  createScanFeedback({ createAudio: () => found.audio }).play('found');
  assert.equal(audible(found.tones).length, 1);
  assert.ok(audible(found.tones)[0].hz >= 2000);

  const missing = fakeAudio();
  createScanFeedback({ createAudio: () => missing.audio }).play('missing');
  const [first, second] = audible(missing.tones);
  assert.equal(audible(missing.tones).length, 2);
  assert.ok(first.hz < 500 && second.hz < 500);
  assert.ok(second.startAt > first.stopAt, 'ada jeda di antara dua nada');
});

test('getar ikut berbeda, dan scan tetap jalan bila suara tidak tersedia', async () => {
  const { createScanFeedback } = await loadTs('src/lib/scanFeedback.ts');
  const patterns = [];
  const feedback = createScanFeedback({ createAudio: () => { throw new Error('no audio'); }, vibrate: pattern => patterns.push(pattern) });
  assert.doesNotThrow(() => { feedback.play('found'); feedback.play('missing'); feedback.unlock(); });
  assert.deepEqual(patterns, [60, [90, 70, 90]]);
  assert.doesNotThrow(() => createScanFeedback({}).play('found'));
});

test('unlock membuka suara dari ketukan tanpa bunyi yang terdengar', async () => {
  const { createScanFeedback } = await loadTs('src/lib/scanFeedback.ts');
  const fake = fakeAudio();
  createScanFeedback({ createAudio: () => fake.audio }).unlock();
  assert.equal(fake.resumes(), 1);
  assert.ok(fake.tones.length >= 1);
  assert.equal(audible(fake.tones).length, 0);
});

test('Barang & Jasa memakai bunyi hanya untuk hasil kamera, bukan ketikan manual', () => {
  const dialog = read('src/components/BarcodeScannerDialog.tsx');
  assert.match(dialog, /detectedRef\.current\(text, 'camera'\)/);
  assert.match(dialog, /onDetected\(manual\.trim\(\), 'manual'\)/);
  assert.doesNotMatch(dialog, /navigator\.vibrate/, 'getar sekarang diatur scanFeedback bersama bunyi');
  const page = read('src/pages/ItemsAndServices.tsx');
  assert.match(page, /if \(source === 'camera'\) scanFeedback\.play\(matches\.length \? 'found' : 'missing'\)/);
  assert.match(page, /onClick=\{\(\) => \{ scanFeedback\.unlock\(\); setScanMiss\(null\); setShowScanner\(true\); \}\}/);
});
