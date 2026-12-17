import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadComponent, render } from './helpers/render-component.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const ItemInfoPhone = await loadComponent('src/components/ItemInfoPhone.tsx');
const item = (extra = {}) => ({
  id: 'IT-1', code: 'BF-1055', name: 'AC CLEANER WURTH', type: 'Persediaan', categoryName: 'Chemical', unit: 'CAN', sellingPrice: 50000, ...extra,
});
const show = (extra, props = {}) => render(ItemInfoPhone, { item: item(extra), warehouses: [], vehicles: [], catalog: [], onHistory: () => undefined, ...props });

test('rincian barang di HP menampilkan foto di paling atas, bisa diketuk untuk layar penuh', () => {
  const html = show({ imageUrl: '/uploads/items/bf-1055.jpg' });
  assert.match(html, /<img src="\/uploads\/items\/bf-1055\.jpg"/);
  assert.match(html, /aria-label="Lihat foto AC CLEANER WURTH layar penuh"/);
  assert.ok(html.indexOf('<img') < html.indexOf('AC CLEANER WURTH</h3>'), 'foto di atas nama barang');
});

test('belum ada foto: pengguna yang boleh mengubah langsung bisa ambil foto dari rincian', () => {
  const html = show({ imageUrl: null }, { onImageChanged: () => undefined });
  assert.match(html, /Belum ada foto barang/);
  assert.match(html, /Ambil foto/);
  assert.match(html, /capture="environment"/);
});

test('belum ada foto dan tidak boleh mengubah: tidak ada kotak foto kosong', () => {
  const html = show({ imageUrl: null });
  assert.doesNotMatch(html, /Belum ada foto barang|Ambil foto|<img/);
});

test('tab Gambar terlihat di HP tanpa membuka Lainnya, dan unggah foto memakai satu hook bersama', () => {
  const page = read('src/pages/ItemsAndServices.tsx');
  assert.doesNotMatch(page, /itemFormTab === 'general' && !openSections\.more \? 'max-sm:hidden '/);
  assert.match(page, /onImageChanged=\{hasPermission\('item:edit'\) \? itemImageChanged : undefined\}/);
  assert.match(page, /<ItemImagePanel [^>]*onChanged=\{itemImageChanged\}/);
  for (const file of ['src/components/ItemImagePanel.tsx', 'src/components/ItemInfoPhone.tsx']) {
    assert.match(read(file), /useItemImageUpload\(/, file);
  }
});
