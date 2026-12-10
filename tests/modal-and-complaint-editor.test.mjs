import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const loadTs = async path => {
  const code = transformSync(read(path), { loader: 'ts', format: 'esm', target: 'es2022' }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};

test('dialog teratas dipilih dari z-index tertinggi, seri dimenangkan yang paling akhir', async () => {
  const { pickTopmostDialog } = await loadTs('src/lib/dialogStack.ts');
  assert.equal(pickTopmostDialog([]), null);
  assert.equal(pickTopmostDialog([{ id: 'a', zIndex: 60 }]), 'a');
  assert.equal(pickTopmostDialog([{ id: 'a', zIndex: 60 }, { id: 'b', zIndex: 100 }, { id: 'c', zIndex: 80 }]), 'b');
  assert.equal(pickTopmostDialog([{ id: 'a', zIndex: 60 }, { id: 'b', zIndex: 60 }]), 'b');
  assert.equal(pickTopmostDialog([{ id: 'a', zIndex: 0 }, { id: 'b', zIndex: 0 }]), 'b');
});

test('template keluhan: tambah menolak kosong dan duplikat tanpa membedakan huruf besar', async () => {
  const { addComplaintTemplate } = await loadTs('src/lib/complaintTemplates.ts');
  assert.deepEqual(addComplaintTemplate(['AC panas'], '  Berisik  '), { draft: ['AC panas', 'Berisik'] });
  assert.deepEqual(addComplaintTemplate(['AC panas'], '   '), { draft: ['AC panas'] });
  assert.deepEqual(addComplaintTemplate(['AC panas'], 'ac PANAS'), { draft: ['AC panas'], error: 'Template "ac PANAS" sudah ada.' });
});

test('template keluhan: ubah dan hapus per indeks tidak mengubah daftar asal', async () => {
  const { updateComplaintTemplate, deleteComplaintTemplate } = await loadTs('src/lib/complaintTemplates.ts');
  const draft = ['a', 'b', 'c'];
  assert.deepEqual(updateComplaintTemplate(draft, 1, 'B2'), ['a', 'B2', 'c']);
  assert.deepEqual(deleteComplaintTemplate(draft, 0), ['b', 'c']);
  assert.deepEqual(draft, ['a', 'b', 'c']);
});

test('template keluhan: selesai membersihkan spasi dan kembali ke bawaan bila kosong', async () => {
  const { finalizeComplaintTemplates } = await loadTs('src/lib/complaintTemplates.ts');
  const defaults = ['AC tidak dingin', 'Berisik'];
  assert.deepEqual(finalizeComplaintTemplates([' x ', '', '  ', 'y'], defaults), ['x', 'y']);
  assert.deepEqual(finalizeComplaintTemplates(['', '  '], defaults), defaults);
});

test('Modal bersama: role dialog, judul terhubung, Esc hanya untuk dialog teratas, tanpa portal', () => {
  assert.ok(existsSync(new URL('../src/components/ui/Modal.tsx', import.meta.url)));
  const modal = read('src/components/ui/Modal.tsx');
  assert.match(modal, /role="dialog"/);
  assert.match(modal, /aria-modal="true"/);
  assert.match(modal, /aria-labelledby=\{titleId\}/);
  assert.match(modal, /useId\(\)/);
  assert.match(modal, /event\.key === 'Escape'/);
  assert.match(modal, /isTopmostDialog\(/);
  assert.match(read('src/lib/dialogStack.ts'), /export const isTopmostDialog[\s\S]*?pickTopmostDialog\(/);
  assert.match(modal, /busy/);
  // Portal akan melepas modal dari #root sehingga gaya field global tidak berlaku.
  assert.doesNotMatch(modal, /createPortal/);
  for (const layer of ['dialog', 'nested', 'alert']) assert.match(modal, new RegExp(`${layer}:`));
  assert.match(modal, /var\(--app-dialog-header\)/);
  assert.doesNotMatch(modal, /gradient|indigo|violet|purple/);
  assert.match(read('src/index.css'), /--app-dialog-header:/);
});

test('Edit List Keluhan dipisah menjadi komponen sendiri yang memakai Modal bersama', () => {
  assert.ok(existsSync(new URL('../src/pages/work-orders/ComplaintTemplateEditor.tsx', import.meta.url)));
  const editor = read('src/pages/work-orders/ComplaintTemplateEditor.tsx');
  assert.match(editor, /from '\.\.\/\.\.\/components\/ui\/Modal'/);
  assert.match(editor, /from '\.\.\/\.\.\/lib\/complaintTemplates'/);
  assert.doesNotMatch(editor, /fixed inset-0/);
  assert.doesNotMatch(editor, /gradient|indigo/);

  const page = read('src/pages/WorkOrders.tsx');
  assert.match(page, /from '\.\/work-orders\/ComplaintTemplateEditor'/);
  assert.match(page, /<ComplaintTemplateEditor/);
  assert.match(page, /const \[showComplaintEditor/);
  for (const gone of ['newComplaintTemplate', 'complaintTemplateDraft', 'const addComplaintTemplate', 'const finishComplaintEditor', 'Edit Template Keluhan Modal']) {
    assert.ok(!page.includes(gone), `WorkOrders.tsx masih memuat ${gone}`);
  }
});

test('fokus dikembalikan hanya ke elemen yang masih ada di halaman', async () => {
  const { restoreFocus } = await loadTs('src/lib/dialogStack.ts');
  let focused = 0;
  const live = { isConnected: true, focus: () => { focused += 1; } };
  const gone = { isConnected: false, focus: () => { focused += 100; } };
  assert.equal(restoreFocus(live), true);
  assert.equal(restoreFocus(gone), false);
  assert.equal(restoreFocus(null), false);
  assert.equal(restoreFocus({ isConnected: true }), false);
  assert.equal(focused, 1);
});

test('Modal dan AccurateNotificationDialog berbagi pemulihan fokus dan Esc dialog teratas', () => {
  const hook = read('src/hooks/useDialogFocus.ts');
  const modal = read('src/components/ui/Modal.tsx');
  const notice = read('src/components/AccurateNotificationDialog.tsx');
  assert.match(hook, /restoreFocus\(previous\)/);
  for (const source of [modal, notice]) {
    assert.match(source, /useDialogFocus\(/);
    assert.match(source, /isTopmostDialog\(overlayRef\.current\)/);
  }
});

const memoryStorage = (initial = {}) => {
  const store = { ...initial };
  return { store, getItem: key => (key in store ? store[key] : null), setItem: (key, value) => { store[key] = String(value); } };
};

test('template keluhan tersimpan: versi lama diganti bawaan, data rusak kembali ke bawaan', async () => {
  const { readStoredComplaintTemplates, COMPLAINT_TEMPLATE_KEY, COMPLAINT_TEMPLATE_VERSION_KEY, COMPLAINT_TEMPLATE_VERSION } = await loadTs('src/lib/complaintTemplates.ts');
  const defaults = ['AC kurang dingin', 'AC berisik'];
  assert.equal(COMPLAINT_TEMPLATE_KEY, 'dokterac_complaint_templates');
  assert.equal(COMPLAINT_TEMPLATE_VERSION_KEY, 'dokterac_complaint_templates_version');
  assert.equal(COMPLAINT_TEMPLATE_VERSION, '2');

  const outdated = memoryStorage({ [COMPLAINT_TEMPLATE_KEY]: '["Lama"]', [COMPLAINT_TEMPLATE_VERSION_KEY]: '1' });
  assert.deepEqual(readStoredComplaintTemplates(() => outdated, defaults), defaults);
  assert.equal(outdated.store[COMPLAINT_TEMPLATE_KEY], JSON.stringify(defaults), 'versi lama ditimpa bawaan');
  assert.equal(outdated.store[COMPLAINT_TEMPLATE_VERSION_KEY], '2');

  const current = memoryStorage({ [COMPLAINT_TEMPLATE_KEY]: '["Freon bocor"]', [COMPLAINT_TEMPLATE_VERSION_KEY]: '2' });
  assert.deepEqual(readStoredComplaintTemplates(() => current, defaults), ['Freon bocor']);
  for (const saved of ['[]', '{"a":1}', 'bukan json']) {
    const broken = memoryStorage({ [COMPLAINT_TEMPLATE_KEY]: saved, [COMPLAINT_TEMPLATE_VERSION_KEY]: '2' });
    assert.deepEqual(readStoredComplaintTemplates(() => broken, defaults), defaults, `isi ${saved} kembali ke bawaan`);
  }
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.deepEqual(readStoredComplaintTemplates(() => blocked, defaults), defaults, 'storage diblokir tidak membuat halaman gagal');
  assert.deepEqual(readStoredComplaintTemplates(() => { throw new Error('SecurityError'); }, defaults), defaults, 'akses localStorage yang melempar error juga aman');
});

test('template keluhan disimpan bersih, unik, dan bertanda versi', async () => {
  const { cleanComplaintTemplates, writeStoredComplaintTemplates, COMPLAINT_TEMPLATE_KEY, COMPLAINT_TEMPLATE_VERSION_KEY } = await loadTs('src/lib/complaintTemplates.ts');
  assert.deepEqual(cleanComplaintTemplates([' AC berisik ', '', 'AC berisik', 'Freon bocor', '  ']), ['AC berisik', 'Freon bocor']);
  const storage = memoryStorage();
  writeStoredComplaintTemplates(() => storage, ['AC berisik']);
  assert.equal(storage.store[COMPLAINT_TEMPLATE_KEY], '["AC berisik"]');
  assert.equal(storage.store[COMPLAINT_TEMPLATE_VERSION_KEY], '2');
});

test('penyimpanan template keluhan WO lewat hook, tombol buka tetap di halaman', () => {
  const page = read('src/pages/WorkOrders.tsx');
  const hook = read('src/pages/work-orders/useComplaintTemplates.ts');
  assert.match(page, /const \{ complaintTemplates, saveComplaintTemplates \} = useComplaintTemplates\(\)/);
  assert.ok(!page.includes('localStorage'), 'halaman WO tidak lagi menyentuh localStorage');
  assert.ok(!page.includes('COMPLAINT_TEMPLATE_KEY'));
  assert.match(hook, /readStoredComplaintTemplates\(\(\) => localStorage, DEFAULT_COMPLAINT_TEMPLATES\)/);
  assert.match(hook, /writeStoredComplaintTemplates\(\(\) => localStorage, cleaned\)/);
});
