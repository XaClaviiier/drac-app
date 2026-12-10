import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const loadTs = async path => {
  const code = transformSync(read(path), { loader: 'ts', format: 'esm', target: 'es2022' }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

test('panggilan saat idle langsung menjalankan tugas satu kali', async () => {
  const { coalesceAsync } = await loadTs('src/lib/coalesce.ts');
  let runs = 0;
  const run = coalesceAsync(async () => { runs += 1; });
  await run();
  assert.equal(runs, 1);
  await run();
  assert.equal(runs, 2);
});

test('banyak panggilan saat tugas berjalan digabung menjadi satu putaran susulan', async () => {
  const { coalesceAsync } = await loadTs('src/lib/coalesce.ts');
  const gates = [deferred(), deferred()];
  let runs = 0;
  const run = coalesceAsync(() => gates[runs++].promise);

  const first = run();
  const second = run();
  const third = run();
  assert.equal(runs, 1);

  gates[0].resolve();
  await first;
  await Promise.resolve();
  assert.equal(runs, 2, 'putaran susulan dimulai setelah putaran pertama selesai');

  let secondDone = false;
  second.then(() => { secondDone = true; });
  await Promise.resolve();
  assert.equal(secondDone, false, 'pemanggil kedua menunggu putaran susulan, bukan putaran lama');

  gates[1].resolve();
  await Promise.all([second, third]);
  assert.equal(runs, 2);
});

test('kegagalan diteruskan ke pemanggilnya dan tidak mengunci panggilan berikutnya', async () => {
  const { coalesceAsync } = await loadTs('src/lib/coalesce.ts');
  let runs = 0;
  const run = coalesceAsync(async () => {
    runs += 1;
    if (runs === 1) throw new Error('gagal');
  });
  await assert.rejects(run(), /gagal/);
  await run();
  assert.equal(runs, 2);
});

test('AppContext menggabungkan refreshData lewat coalesceAsync', () => {
  const context = read('src/context/AppContext.tsx');
  assert.match(context, /coalesceAsync/);
  assert.match(context, /const refreshData = \(\) => refreshCoalescer\.current\(\)/);
});
