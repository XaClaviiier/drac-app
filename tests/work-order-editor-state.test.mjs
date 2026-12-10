import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadComponent } from './helpers/render-component.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const page = () => read('src/pages/WorkOrders.tsx');

test('pending resolver: permintaan baru membatalkan yang lama, settle hanya sekali', async () => {
  const createPendingResolver = await loadComponent('src/lib/pendingResolver.ts', 'createPendingResolver');
  const pending = createPendingResolver(false);
  const calls = [];
  pending.begin(value => calls.push(['first', value]));
  pending.begin(value => calls.push(['second', value]));
  assert.deepEqual(calls, [['first', false]], 'permintaan lama ditutup dengan nilai batal');
  pending.settle(true);
  pending.settle(true);
  assert.deepEqual(calls, [['first', false], ['second', true]], 'settle kedua tidak memanggil apa pun');
  assert.equal(pending.isPending(), false);
});

test('catatan teknisi: catatan lama WO dan gabungan riwayat server', async () => {
  const legacyWorkNoteEntries = await loadComponent('src/lib/workOrderNotes.ts', 'legacyWorkNoteEntries');
  const mergeSavedWorkNotes = await loadComponent('src/lib/workOrderNotes.ts', 'mergeSavedWorkNotes');
  const legacy = legacyWorkNoteEntries({ id: 'WO-1', date: '2026-12-01', updatedAt: '2026-12-02T08:00:00', technicianName: 'Andi', notes: ' Cek kompresor ', complaintComment: 'Bunyi' });
  assert.deepEqual(legacy, [
    { id: 'legacy-note-WO-1', at: '2026-12-02T08:00:00', author: 'Andi', text: 'Cek kompresor' },
    { id: 'legacy-comment-WO-1', at: '2026-12-02T08:00:00', author: 'Andi', text: 'Bunyi' },
  ]);
  assert.deepEqual(legacyWorkNoteEntries({ id: 'WO-2', date: '2026-12-01', notes: '  ' }), []);
  assert.equal(legacyWorkNoteEntries({ id: 'WO-3', date: '2026-12-01', notes: 'x' })[0].at, '2026-12-01T12:00:00');
  assert.equal(legacyWorkNoteEntries({ id: 'WO-3', date: '2026-12-01', notes: 'x' })[0].author, 'Catatan sebelumnya');

  const local = { id: 'n-local', at: '2026-12-10T10:00:00', author: 'Andi', text: 'baru' };
  const merged = mergeSavedWorkNotes([{ id: 's1', at: '2026-12-09T10:00:00', author: 'Budi', text: 'server' }], [legacy[0], local]);
  assert.deepEqual(merged.map(entry => entry.id), ['s1', 'n-local', 'legacy-note-WO-1'], 'server dulu, lalu catatan lokal, catatan lama paling bawah');
});

test('kontak cepat: payload simpan, pilihan kontak, dan pembersihan setelah hapus', async () => {
  const lib = 'src/lib/workOrderQuickContact.ts';
  const quickContactPayload = await loadComponent(lib, 'quickContactPayload');
  const visitContactPatch = await loadComponent(lib, 'visitContactPatch');
  const deactivatedContactPayload = await loadComponent(lib, 'deactivatedContactPayload');
  const clearRemovedContact = await loadComponent(lib, 'clearRemovedContact');
  const EMPTY_QUICK_CONTACT = await loadComponent(lib, 'EMPTY_QUICK_CONTACT');

  assert.deepEqual(EMPTY_QUICK_CONTACT, { name: '', phone: '', description: '' });
  assert.deepEqual(quickContactPayload('C1', { name: ' supri ', phone: ' 0811 ', description: ' supir ' }), {
    customerId: 'C1', name: 'SUPRI', phone: '0811', relationshipLabel: 'supir', roles: [], vehicleAssignments: [],
    isActive: true, isPrimaryPic: false, isBillingContact: false,
  });
  assert.deepEqual(visitContactPatch({ id: 'P2', name: 'Supri', phone: '0811' }), { driverContactId: 'P2', driverName: 'Supri', driverPhone: '0811' });
  assert.deepEqual(visitContactPatch(undefined), { driverContactId: '', driverName: '', driverPhone: '' });

  const person = { id: 'P2', customerId: 'C1', name: 'Supri', phone: '0811', email: '', relationshipLabel: 'Supir', roles: ['Supir'], vehicleAssignments: [], isPrimaryPic: true, isBillingContact: true, isActive: true };
  assert.deepEqual(deactivatedContactPayload(person), {
    customerId: 'C1', name: 'Supri', phone: '0811', email: '', relationshipLabel: 'Supir', roles: ['Supir'], vehicleAssignments: [],
    isPrimaryPic: false, isBillingContact: false, isActive: false,
  });

  const form = { driverContactId: 'P2', driverName: 'Supri', driverPhone: '0811', approvalContactId: 'P2', billingContactId: 'P9', other: 1 };
  assert.deepEqual(clearRemovedContact(form, 'P2', 'P1'), { driverContactId: '', driverName: '', driverPhone: '', approvalContactId: 'P1', billingContactId: 'P9', other: 1 });
  assert.deepEqual(clearRemovedContact(form, 'P7', 'P1'), form, 'kontak lain tidak menyentuh form');
});

test('state editor WO dipindah ke hook terpisah', () => {
  const source = page();
  assert.match(source, /useAccurateDialogs\(\)/);
  assert.match(source, /useWorkOrderWorkNotes\(/);
  assert.match(source, /useWorkOrderQuickContact\(/);
  assert.match(source, /useCustomerVehicleCorrection\(\)/);
  for (const name of ['accurateDialogResolver', 'accuratePromptResolver', 'setWorkNoteEntries', 'setQuickContactSaving', 'setQuickContactDeletingId', "useState({ name: '', phone: '', description: '' })"]) {
    assert.ok(!source.includes(name), `${name} tidak lagi di halaman`);
  }
  assert.doesNotMatch(source, /<AccurateNotificationDialog\s+open=\{Boolean\(accurate(?:Dialog|Prompt)\)\}/);
});

test('timeline keuangan WO: target muat dan data milik WO yang tepat', async () => {
  const lib = 'src/pages/work-orders/workOrderFinancialTimeline.ts';
  const financialTimelineTarget = await loadComponent(lib, 'financialTimelineTarget');
  const financialTimelineFor = await loadComponent(lib, 'financialTimelineFor');
  const EMPTY = await loadComponent(lib, 'EMPTY_FINANCIAL_TIMELINE');
  const detail = { id: 'WO-D' };
  const editing = { id: 'WO-E' };
  assert.equal(financialTimelineTarget(detail, editing, 'details'), detail, 'detail WO selalu dimuat');
  assert.equal(financialTimelineTarget(null, editing, 'payment'), editing);
  assert.equal(financialTimelineTarget(null, editing, 'info'), editing);
  assert.equal(financialTimelineTarget(null, editing, 'details'), null, 'tab Rincian tidak memuat timeline');
  assert.equal(financialTimelineTarget(null, null, 'payment'), null);
  const timeline = { ...EMPTY, woId: 'WO-E', payments: [{ id: 'PAY-1' }] };
  assert.equal(financialTimelineFor(timeline, 'WO-E'), timeline);
  assert.equal(financialTimelineFor(timeline, 'WO-X'), EMPTY, 'data WO lain tidak dipakai');
});

test('timeline keuangan WO dimuat lewat hook', () => {
  const source = page();
  assert.match(source, /useWorkOrderFinancialTimeline\(\{ detailWO, editingWO, documentTab \}\)/);
  assert.ok(!source.includes('setFinancialTimeline'), 'state timeline tidak lagi di halaman');
});

test('penyelesaian WO: isi awal form, validasi pengukuran, dan WO selesai', async () => {
  const lib = 'src/lib/workOrderCompletion.ts';
  const completionFormFromWorkOrder = await loadComponent(lib, 'completionFormFromWorkOrder');
  const validateCompletion = await loadComponent(lib, 'validateCompletion');
  const buildCompletedWorkOrder = await loadComponent(lib, 'buildCompletedWorkOrder');
  const applyCompletionBillingTreatment = await loadComponent(lib, 'applyCompletionBillingTreatment');

  const wo = {
    id: 'WO-C', woNumber: 'WO-C1', status: 'Proses', total: 150000, billingTreatment: 'normal',
    services: [{ id: 'S1', price: 150000, qty: 1 }], finalTemperature: 0, finalLp: null, findings: '  Isi freon  ',
    statusLog: [{ from: 'Register', to: 'Proses', at: 'x' }],
  };
  assert.deepEqual(completionFormFromWorkOrder(wo), { temperature: '0', lp: '', hp: '', note: 'Isi freon' }, 'nilai 0 tetap tampil, null jadi kosong');

  const form = (patch = {}) => ({ temperature: '', lp: '', hp: '', note: '', ...patch });
  assert.deepEqual(validateCompletion({ ...wo, services: [] }, form({ note: 'ok' })), { ok: false, error: 'Isi rincian pekerjaan. Untuk total Rp0, pilih Gratis / Goodwill.' });
  assert.deepEqual(validateCompletion({ ...wo, total: 0 }, form({ note: 'ok' })), { ok: false, error: 'Isi rincian pekerjaan. Untuk total Rp0, pilih Gratis / Goodwill.' });
  assert.deepEqual(validateCompletion(wo, form({ temperature: '8' })), { ok: false, error: 'Jika mengisi hasil pengukuran, Suhu, LP, dan HP harus diisi lengkap.' });
  assert.deepEqual(validateCompletion(wo, form({ note: '   ' })), { ok: false, error: 'Isi Suhu, LP, dan HP secara lengkap atau tuliskan catatan hasil pekerjaan.' });
  assert.deepEqual(validateCompletion(wo, form({ temperature: '8', lp: 'x', hp: '180' })), { ok: false, error: 'Nilai Suhu, LP, atau HP tidak valid. Gunakan angka, misalnya 8 atau 35.5.' });
  assert.deepEqual(validateCompletion(wo, form({ temperature: '8', lp: '35,5', hp: '180' })), { ok: true, measurements: [8, 35.5, 180] });
  assert.deepEqual(validateCompletion(wo, form({ note: 'AC dingin' })), { ok: true, measurements: null });

  const user = { id: 'U1', name: 'Budi' };
  const measured = buildCompletedWorkOrder(wo, form({ note: ' ' }), [8, 35.5, 180], user, '2026-12-10T05:00:00.000Z');
  assert.equal(measured.status, 'Selesai');
  assert.deepEqual([measured.finalTemperature, measured.finalLp, measured.finalHp], [8, 35.5, 180]);
  assert.equal(measured.findings, wo.findings, 'catatan kosong tidak menimpa temuan lama');
  assert.deepEqual(measured.statusLog.at(-1), {
    from: 'Proses', to: 'Selesai', at: '2026-12-10T05:00:00.000Z', byUserId: 'U1', byUserName: 'Budi',
    reason: 'Pekerjaan selesai dan hasil akhir dicatat.',
  });
  assert.equal(measured.statusLog.length, 2);
  const noted = buildCompletedWorkOrder({ ...wo, statusLog: undefined }, form({ note: ' AC dingin ' }), null, null, 'T');
  assert.deepEqual([noted.finalTemperature, noted.finalLp, noted.findings], [0, null, 'AC dingin'], 'tanpa pengukuran nilai lama dipertahankan');
  assert.deepEqual(noted.statusLog, [{ from: 'Proses', to: 'Selesai', at: 'T', byUserId: '-', byUserName: 'System', reason: 'Pekerjaan selesai dan hasil akhir dicatat.' }]);

  const goodwill = applyCompletionBillingTreatment(wo, 'goodwill');
  assert.deepEqual([goodwill.billingTreatment, goodwill.total, goodwill.services[0].price], ['goodwill', 0, 0]);
  const normal = applyCompletionBillingTreatment(wo, 'normal');
  assert.deepEqual([normal.total, normal.services], [150000, wo.services], 'normal tidak mengubah harga');
});

test('penyelesaian dan catatan hasil kerja WO dipindah ke hook', () => {
  const source = page();
  const hook = read('src/pages/work-orders/useWorkOrderCompletion.ts');
  assert.match(source, /useWorkOrderCompletion\(\{/);
  for (const name of ['const completeWorkOrder =', 'const saveWorkResult =', 'setCompletionWO', 'setWorkResultText(']) {
    assert.ok(!source.includes(name), `${name} tidak lagi di halaman`);
  }
  assert.match(hook, /validateCompletion\(completionWO, completionForm\)/);
  assert.match(hook, /buildCompletedWorkOrder\(/);
});

test('hapus WO: berfaktur atau status Dikerjakan ditolak dengan pesan, Register boleh', async () => {
  const deleteBlockNotice = await loadComponent('src/pages/work-orders/workOrderDelete.ts', 'deleteBlockNotice');
  assert.deepEqual(deleteBlockNotice({ woNumber: 'WO-1', status: 'Register', invoiceId: 'INV-1', invoiceNumber: 'FJ-9' }), {
    title: 'WO Tidak Dapat Dihapus',
    message: 'WO WO-1 sudah terhubung dengan Faktur FJ-9. Hapus pembayaran dan faktur terlebih dahulu.',
  });
  assert.match(deleteBlockNotice({ woNumber: 'WO-2', status: 'Register', invoiceId: 'INV-2' }).message, /Faktur -\./, 'nomor faktur kosong tampil sebagai -');
  const locked = deleteBlockNotice({ woNumber: 'WO-3', status: 'Proses' });
  assert.equal(locked.title, 'WO Tidak Dapat Dihapus');
  assert.match(locked.message, /^WO WO-3 berstatus .+ dan tidak dapat dihapus permanen\. Gunakan pembatalan atau arsip agar histori tetap tersimpan\.$/);
  assert.equal(deleteBlockNotice({ woNumber: 'WO-4', status: 'Register' }), null);
});

test('dialog hapus WO dipindah ke hook', () => {
  const source = page();
  const hook = read('src/pages/work-orders/useWorkOrderDelete.tsx');
  assert.match(source, /const \{ handleDelete, deleteDialogs \} = useWorkOrderDelete\(\{/);
  assert.match(source, /\{deleteDialogs\}/);
  for (const name of ['const handleDelete =', 'const confirmDeleteWorkOrder', 'setDeleteDialogWO', 'setDeleteNotice', 'isDeletingWO']) {
    assert.ok(!source.includes(name), `${name} tidak lagi di halaman`);
  }
  assert.match(hook, /const blocked = deleteBlockNotice\(wo\)/);
});

test('pencarian layanan WO dan penutupan panel Favorit lewat hook', () => {
  const source = page();
  const search = read('src/pages/work-orders/useWorkOrderServiceSearch.ts');
  const dismiss = read('src/hooks/useDismissOnOutside.ts');
  assert.match(source, /= useWorkOrderServiceSearch\(\)/);
  assert.match(source, /useDismissOnOutside\(showQuickServices, quickServicesRef, /);
  for (const name of ['setIsServiceSearching', 'closeWhenFocusLeaves', "useState('')\n  const [serviceSearchFocused"]) {
    assert.ok(!source.includes(name), `${name} tidak lagi di halaman`);
  }
  assert.match(search, /window\.setTimeout\(\(\) => setIsServiceSearching\(false\), 180\)/);
  assert.match(dismiss, /onDismissRef\.current = onDismiss/);
  assert.match(dismiss, /if \(!open\) return;/);
});
