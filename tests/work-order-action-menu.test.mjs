import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadComponent } from './helpers/render-component.mjs';

const menuModule = 'src/pages/work-orders/actionMenu.ts';
const load = name => loadComponent(menuModule, name);

test('Esc menutup menu aksi dan mengembalikan fokus ke summary', async () => {
  const handleActionMenuKeyDown = await load('handleActionMenuKeyDown');
  let focused = false;
  const menu = { open: true, querySelector: () => ({ focus: () => { focused = true; } }) };
  handleActionMenuKeyDown({ key: 'Enter', currentTarget: menu });
  assert.equal(menu.open, true);
  handleActionMenuKeyDown({ key: 'Escape', currentTarget: menu });
  assert.equal(menu.open, false);
  assert.equal(focused, true);
});

test('menu tertutup setelah memilih tombol, tetapi tidak saat klik area kosong', async () => {
  const closeActionMenuAfterChoice = await load('closeActionMenuAfterChoice');
  const menu = { open: true };
  const panel = { closest: () => menu };
  closeActionMenuAfterChoice({ target: { closest: () => null }, currentTarget: panel });
  assert.equal(menu.open, true);
  closeActionMenuAfterChoice({ target: { closest: () => ({}) }, currentTarget: panel });
  assert.equal(menu.open, false);
});

test('blur ke luar menu menutupnya; fokus pindah di dalam menu tidak', async () => {
  const handleActionMenuBlur = await load('handleActionMenuBlur');
  const inside = {};
  const menu = { open: true, contains: node => node === inside };
  handleActionMenuBlur({ relatedTarget: inside, currentTarget: menu });
  assert.equal(menu.open, true);
  handleActionMenuBlur({ relatedTarget: null, currentTarget: menu });
  assert.equal(menu.open, false);
});

test('WorkOrders.tsx memakai modul menu aksi, tidak mendefinisikan ulang', () => {
  const page = readFileSync(new URL('../src/pages/WorkOrders.tsx', import.meta.url), 'utf8');
  assert.match(page, /from '\.\/work-orders\/actionMenu'/);
  assert.doesNotMatch(page, /const handleActionMenuKeyDown =/);
  assert.doesNotMatch(page, /const closeActionMenuAfterChoice =/);
  assert.match(page, /useCloseActionMenusOnOutsideClick\(\)/);
});
