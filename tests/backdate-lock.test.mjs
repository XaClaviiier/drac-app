import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { loadComponent, render } from './helpers/render-component.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const lockedBackdateValues = await loadComponent('src/lib/backdateLock.ts', 'lockedBackdateValues');
const backdateLockAction = await loadComponent('src/lib/backdateLock.ts', 'backdateLockAction');
const BackdateLockButton = await loadComponent('src/components/BackdateLockButton.tsx');

const now = { date: '2026-12-10', time: '09:30' };

test('dikunci: dokumen baru kembali ke sekarang, dokumen tersimpan kembali ke tanggal awalnya', () => {
  assert.deepEqual(lockedBackdateValues(null, now), now);
  assert.deepEqual(lockedBackdateValues({ date: '2026-12-01', time: '14:05' }, now), { date: '2026-12-01', time: '14:05' });
});

test('tombol: tanpa hak ditolak, terbuka dikunci, terkunci dibuka', () => {
  assert.equal(backdateLockAction({ unlocked: false, canBackdate: false }), 'deny');
  assert.equal(backdateLockAction({ unlocked: true, canBackdate: false }), 'deny');
  assert.equal(backdateLockAction({ unlocked: true, canBackdate: true }), 'lock');
  assert.equal(backdateLockAction({ unlocked: false, canBackdate: true }), 'unlock');
});

test('label dan ikon tombol seragam di semua dokumen', () => {
  const base = { canBackdate: true, subject: 'tanggal', documentLabel: 'faktur', lockHint: 'Kunci dan kembalikan ke tanggal tersimpan', onUnlock() {}, onLock() {}, onDenied() {} };
  const locked = render(BackdateLockButton, { ...base, unlocked: false });
  assert.match(locked, /aria-label="Buka tanggal mundur"/);
  assert.match(locked, /aria-pressed="false"/);
  assert.match(locked, /h-10 w-10/);
  const open = render(BackdateLockButton, { ...base, unlocked: true, size: 'lg' });
  assert.match(open, /aria-label="Kunci tanggal faktur"/);
  assert.match(open, /title="Kunci dan kembalikan ke tanggal tersimpan"/);
  assert.match(open, /aria-pressed="true"/);
  assert.match(open, /h-\[42px\] w-\[42px\]/);
  assert.notEqual(locked.match(/<svg[^>]*class="([^"]*)"/)?.[1], open.match(/<svg[^>]*class="([^"]*)"/)?.[1], 'ikon terkunci dan terbuka berbeda');
});

test('WO desktop, WO mobile, dan Faktur memakai tombol yang sama', () => {
  for (const path of ['src/pages/work-orders/WorkOrderPartyFields.tsx', 'src/pages/work-orders/WorkOrderMobileDateTime.tsx', 'src/pages/SalesInvoice.tsx']) {
    const source = read(path);
    assert.match(source, /<BackdateLockButton/, `${path} memakai BackdateLockButton`);
    assert.doesNotMatch(source, /backdate'\) \? set(Wo|Invoice)DateUnlocked\(/, `${path} tidak lagi membuat tombol sendiri`);
  }
  assert.doesNotMatch(read('src/pages/SalesInvoice.tsx'), /window\.alert\('Tidak memiliki hak ubah tanggal faktur\.'\)/);
});

test('WO lama dibuka terkunci dan dikunci kembali ke tanggal tersimpan', () => {
  const page = read('src/pages/WorkOrders.tsx');
  assert.doesNotMatch(page, /setWoDateUnlocked\(wo\.date !== localDateKey\(\)\)/);
  assert.match(page, /const lockWoDate = \(\) => \{/);
  assert.match(page, /lockedBackdateValues\(woDateBaseline\.current, \{ date: localDateKey\(\), time: localTimeKey\(\) \}\)/);
});

test('Faktur dikunci kembali ke tanggal tersimpan atau hari ini', () => {
  const page = read('src/pages/SalesInvoice.tsx');
  assert.match(page, /const lockInvoiceDate = \(\) => \{/);
  assert.match(page, /lockedBackdateValues\(editingInvoice \? \{ date: editingInvoice\.date, time: '' \} : null, \{ date: localDateKey\(\), time: '' \}\)/);
});
