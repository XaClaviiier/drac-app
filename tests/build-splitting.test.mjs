import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const loadTs = async path => {
  const code = transformSync(read(path), { loader: 'ts', format: 'esm', target: 'es2022' }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};

const memoryStorage = () => {
  const values = new Map();
  return {
    getItem: key => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
  };
};

test('chunk gagal dimuat memicu satu reload, tidak berulang dalam jendela waktu yang sama', async () => {
  const { shouldReloadAfterChunkError } = await loadTs('src/lib/chunkReload.ts');
  const storage = memoryStorage();
  assert.equal(shouldReloadAfterChunkError(storage, 1_000_000), true);
  assert.equal(shouldReloadAfterChunkError(storage, 1_005_000), false, 'reload kedua dalam 30 detik ditahan agar tidak loop');
  assert.equal(shouldReloadAfterChunkError(storage, 1_031_000), true);
});

test('storage yang tidak bisa diakses tidak memicu reload berulang', async () => {
  const { shouldReloadAfterChunkError } = await loadTs('src/lib/chunkReload.ts');
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.equal(shouldReloadAfterChunkError(broken, 1_000_000), false);
});

test('build multi-file: tanpa singlefile, halaman dimuat lazy, dan ada pemulihan chunk usang', () => {
  const config = read('vite.config.ts');
  const app = read('src/App.tsx');
  const layout = read('src/components/Layout.tsx');
  const main = read('src/main.tsx');
  const htaccess = read('public/.htaccess');

  assert.doesNotMatch(config, /viteSingleFile/);
  assert.match(app, /const WorkOrders = lazy\(\(\) => import\('\.\/pages\/WorkOrders'\)\)/);
  assert.match(app, /const SalesInvoice = lazy\(\(\) => import\('\.\/pages\/SalesInvoice'\)\)/);
  assert.match(app, /import Login from '\.\/pages\/Login'/, 'halaman login tetap ikut bundle awal');
  assert.doesNotMatch(app, /^import (?!Login\b)\w+ from '\.\/pages\//m);
  assert.match(layout, /<Suspense fallback=/);
  assert.match(main, /vite:preloadError/);
  assert.match(main, /shouldReloadAfterChunkError/);
  assert.match(htaccess, /RewriteRule \^assets\/ - \[L\]/);
});
