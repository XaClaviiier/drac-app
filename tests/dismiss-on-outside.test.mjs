import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { loadComponent } from './helpers/render-component.mjs';

const attachOutsideDismiss = await loadComponent('src/hooks/useDismissOnOutside.ts', 'attachOutsideDismiss');

// Node tidak punya DOM: dokumen tiruan berupa EventTarget, dan target event
// (dokumen itu sendiri) dianggap Node agar cabang `instanceof Node` teruji.
const withFakeDocument = (run) => {
  const previous = { document: globalThis.document, Node: globalThis.Node };
  globalThis.document = new EventTarget();
  globalThis.Node = EventTarget;
  try { return run(globalThis.document); }
  finally { globalThis.document = previous.document; globalThis.Node = previous.Node; }
};
const container = (inside) => ({ contains: () => inside.value });
const keydown = (key) => Object.assign(new Event('keydown'), { key });

test('pointer di luar semua container menutup; di dalam salah satu container tidak', () => withFakeDocument((doc) => {
  const field = { value: false };
  const list = { value: false };
  let dismissed = 0;
  const detach = attachOutsideDismiss(() => [container(field), container(list)], () => { dismissed += 1; });

  list.value = true;
  doc.dispatchEvent(new Event('pointerdown'));
  assert.equal(dismissed, 0, 'pointer di dalam daftar portal tidak menutup');

  list.value = false;
  doc.dispatchEvent(new Event('pointerdown'));
  assert.equal(dismissed, 1);

  detach();
  doc.dispatchEvent(new Event('pointerdown'));
  assert.equal(dismissed, 1, 'listener dilepas saat cleanup');
}));

test('focus-out dan Escape aktif secara bawaan', () => withFakeDocument((doc) => {
  let dismissed = 0;
  const detach = attachOutsideDismiss(() => [container({ value: false })], () => { dismissed += 1; });
  doc.dispatchEvent(new Event('focusin'));
  doc.dispatchEvent(keydown('Escape'));
  doc.dispatchEvent(keydown('Enter'));
  assert.equal(dismissed, 2);
  detach();
}));

test('focus-out dan Escape bisa dimatikan agar perilaku lama pemakai tidak berubah', () => withFakeDocument((doc) => {
  let dismissed = 0;
  const detach = attachOutsideDismiss(() => [container({ value: false })], () => { dismissed += 1; }, { focusOut: false, escape: false });
  doc.dispatchEvent(new Event('focusin'));
  doc.dispatchEvent(keydown('Escape'));
  assert.equal(dismissed, 0);
  doc.dispatchEvent(new Event('pointerdown'));
  assert.equal(dismissed, 1);
  detach();
}));

test('komponen dengan panel tutup-di-luar memakai hook bersama, bukan listener sendiri', () => {
  const users = [
    'src/components/AccountSearch.tsx',
    'src/components/BranchCashMappingSettings.tsx',
    'src/components/ComplaintMultiSelect.tsx',
    'src/components/InventoryList.tsx',
    'src/components/SearchableMultiSelect.tsx',
    'src/components/AccurateActionRailButton.tsx',
  ];
  for (const path of users) {
    const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    assert.match(source, /useDismissOnOutside\(/, `${path} memakai useDismissOnOutside`);
    assert.doesNotMatch(source, /addEventListener\('pointerdown'/, `${path} tidak memasang listener pointerdown sendiri`);
  }
});
