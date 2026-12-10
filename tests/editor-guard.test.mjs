import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const loadTs = async path => {
  const code = transformSync(read(path), { loader: 'ts', format: 'esm', target: 'es2022' }).code;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};

test('tanpa editor terdaftar, navigasi langsung diizinkan', async () => {
  const { createEditorGuardRegistry } = await loadTs('src/lib/editorGuardRegistry.ts');
  const registry = createEditorGuardRegistry();
  assert.equal(await registry.requestLeave(), true);
});

test('editor terdaftar menentukan boleh tidaknya meninggalkan halaman', async () => {
  const { createEditorGuardRegistry } = await loadTs('src/lib/editorGuardRegistry.ts');
  const registry = createEditorGuardRegistry();
  let asked = 0;
  registry.register(async () => { asked += 1; return false; });
  assert.equal(await registry.requestLeave(), false);
  assert.equal(asked, 1);
});

test('pelepasan hanya menghapus guard miliknya sendiri', async () => {
  const { createEditorGuardRegistry } = await loadTs('src/lib/editorGuardRegistry.ts');
  const registry = createEditorGuardRegistry();
  const releaseOld = registry.register(async () => false);
  registry.register(async () => true);
  releaseOld();
  assert.equal(await registry.requestLeave(), true, 'guard terbaru tetap aktif');
});

test('melepas guard terakhir membuat navigasi kembali bebas', async () => {
  const { createEditorGuardRegistry } = await loadTs('src/lib/editorGuardRegistry.ts');
  const registry = createEditorGuardRegistry();
  const release = registry.register(async () => false);
  release();
  assert.equal(await registry.requestLeave(), true);
});

test('editor yang tetap hidup saat pindah modul hanya ditanya ketika tabnya ditutup', async () => {
  const { createEditorGuardRegistry } = await loadTs('src/lib/editorGuardRegistry.ts');
  const registry = createEditorGuardRegistry();
  let asked = 0;
  registry.register(async () => { asked += 1; return false; }, { keepsDraftOnNavigate: true });
  assert.equal(await registry.requestLeave('navigate'), true);
  assert.equal(asked, 0);
  assert.equal(await registry.requestLeave('close-tab'), false);
  assert.equal(asked, 1);
});

test('baseline editor hanya diganti saat sesi editor berganti, bukan saat komponen tampil ulang', async () => {
  const { nextEditorBaseline } = await loadTs('src/lib/editorGuardRegistry.ts');
  const opened = nextEditorBaseline(null, 1, 'awal');
  assert.deepEqual(opened, { session: 1, fingerprint: 'awal' });
  assert.equal(nextEditorBaseline(opened, 1, 'sudah-diubah'), opened, 'tampil ulang (Activity) tidak menimpa baseline');
  assert.deepEqual(nextEditorBaseline(opened, 2, 'dokumen-lain'), { session: 2, fingerprint: 'dokumen-lain' });
});

test('WO dan Faktur memakai useUnsavedEditorGuard; tidak ada lagi guard global di window', () => {
  const workOrders = read('src/pages/WorkOrders.tsx');
  const invoice = read('src/pages/SalesInvoice.tsx');
  const layout = read('src/components/Layout.tsx');
  const hook = read('src/hooks/useUnsavedEditorGuard.tsx');

  for (const source of [workOrders, layout]) assert.doesNotMatch(source, /__dracRequestCloseWorkOrderEditor/);
  assert.match(workOrders, /useUnsavedEditorGuard\(\{/);
  assert.match(invoice, /useUnsavedEditorGuard\(\{/);
  assert.match(layout, /<EditorGuardProvider registry=\{editorGuard\}>/);
  assert.match(layout, /const navigateWithEditorGuard = async/);
  assert.match(layout, /if \(!await editorGuard\.requestLeave\('navigate'\)\) return/);
  assert.match(layout, /if \(!await editorGuard\.requestLeave\('close-tab'\)\) return/);
  assert.match(invoice, /keepsDraftOnNavigate: true/);
  assert.match(invoice, /nextEditorBaseline\(current, invoiceEditorSession, invoiceEditorFingerprint\)/);
  assert.match(invoice, /setInvoiceEditorSession\(session => session \+ 1\)/);
  assert.match(hook, /useBeforeUnloadWarning\(dirty\)/);
});

test('peringatan tutup tab browser memakai satu hook useBeforeUnloadWarning', () => {
  const warning = readFileSync(new URL('../src/hooks/useBeforeUnloadWarning.ts', import.meta.url), 'utf8');
  assert.match(warning, /window\.addEventListener\('beforeunload', handleBeforeUnload\)/);
  assert.match(warning, /window\.removeEventListener\('beforeunload', handleBeforeUnload\)/);
  assert.match(warning, /event\.returnValue = ''/);
  const users = {
    'src/components/CustomerImport.tsx': 'Boolean(busy) || uncertain',
    'src/pages/ChartOfAccounts.tsx': 'dirty',
    'src/pages/GeneralJournal.tsx': 'draftDirty',
    'src/pages/SimpleStockOpname.tsx': 'dirty',
  };
  for (const [path, condition] of Object.entries(users)) {
    const page = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    assert.doesNotMatch(page, /'beforeunload'/, `${path} masih memasang listener sendiri`);
    assert.ok(page.includes(`useBeforeUnloadWarning(${condition});`), `${path} memakai hook`);
  }
});
