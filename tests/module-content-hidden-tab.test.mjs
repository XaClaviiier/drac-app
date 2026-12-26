import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Tab yang tidak aktif tetap ter-mount lewat <Activity mode="hidden">; React menyembunyikannya
// dengan inline `display: none !important`. Aturan :has() pada .app-module-content tidak boleh
// ikut cocok dengan tab tersembunyi, karena overflow: hidden-nya membuat Dashboard tak bisa digulir.
test('aturan :has() .app-module-content mengabaikan tab yang disembunyikan Activity', () => {
  const workspace = source('src/styles/workspace.css');
  const layout = source('src/components/Layout.tsx');
  assert.match(layout, /<ReactActivity [^>]*mode=\{path === activeTabPath \? 'visible' : 'hidden'\}/);

  const hasRules = [...workspace.matchAll(/\.app-module-content:has\(([^{]*)\)\s*\{/g)].map(match => match[1]);
  assert.ok(hasRules.length >= 2, 'aturan :has() .app-module-content tidak ditemukan');
  for (const selector of hasRules) {
    assert.match(selector, /:not\(\[style\*="display: none"\]\)/, `selektor "${selector}" ikut cocok dengan tab tersembunyi`);
  }
});
