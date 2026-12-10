import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadComponent, render } from './helpers/render-component.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('Modal bisa menjadi sheet layar penuh di HP', async () => {
  const Modal = await loadComponent('src/components/ui/Modal.tsx');
  const sheet = render(Modal, { title: 'Uji', onClose: () => {}, fullScreenOnMobile: true }, 'ISI');
  assert.match(sheet, /h-\[100dvh\]/);
  assert.match(sheet, /sm:h-auto/);
  assert.match(sheet, /items-stretch/);
  assert.match(sheet, /sm:max-w-lg/);
  assert.doesNotMatch(sheet, /[" ]max-w-lg/, 'di HP sheet tidak dibatasi lebar');
  assert.match(sheet, /max-sm:!max-w-none/);
  const plain = render(Modal, { title: 'Uji', onClose: () => {} }, 'ISI');
  assert.doesNotMatch(plain, /h-\[100dvh\]/);
});

const completionWO = {
  id: 'wo-1', woNumber: 'WO-001', plateNumber: 'DD 1234 XY', customerName: 'BUDI', vehicleInfo: 'AVANZA',
  total: 350000, billingTreatment: 'normal', services: [], diagnosisTemperature: 12,
};

test('dialog Penyelesaian menampilkan isi form, pengukuran diagnosa, dan galat', async () => {
  const CompletionDialog = await loadComponent('src/pages/work-orders/CompletionDialog.tsx');
  const html = render(CompletionDialog, {
    wo: completionWO, form: { temperature: '8', lp: '35', hp: '180', note: 'AC dingin' }, error: 'Lengkapi pengukuran',
    busy: false, onBillingTreatmentChange: () => {}, onFormChange: () => {}, onClose: () => {}, onSubmit: () => {},
  });
  assert.match(html, /Penyelesaian Pekerjaan/);
  assert.match(html, /WO-001 · DD 1234 XY/);
  assert.match(html, /Rp 350\.000/);
  assert.match(html, /Pengukuran saat diagnosa/);
  assert.match(html, /value="180"/);
  assert.match(html, />AC dingin</);
  assert.match(html, /role="alert"[^>]*>[\s\S]*Lengkapi pengukuran/);
  assert.match(html, /Simpan &amp; Selesaikan/);
});

test('dialog Penyelesaian mengunci tombol saat menyimpan', async () => {
  const CompletionDialog = await loadComponent('src/pages/work-orders/CompletionDialog.tsx');
  const html = render(CompletionDialog, {
    wo: { ...completionWO, diagnosisTemperature: undefined }, form: { temperature: '', lp: '', hp: '', note: '' }, error: '',
    busy: true, onBillingTreatmentChange: () => {}, onFormChange: () => {}, onClose: () => {}, onSubmit: () => {},
  });
  assert.match(html, /Menyimpan\.\.\./);
  assert.doesNotMatch(html, /Pengukuran saat diagnosa/);
  assert.doesNotMatch(html, /role="alert"/);
});

test('dialog Edit Catatan menampilkan keluhan dan keterangan servis', async () => {
  const WorkResultEditorDialog = await loadComponent('src/pages/work-orders/WorkResultEditorDialog.tsx');
  const html = render(WorkResultEditorDialog, {
    wo: completionWO, complaint: 'AC tidak dingin', result: 'Isi freon', busy: false,
    onComplaintChange: () => {}, onResultChange: () => {}, onClose: () => {}, onSave: () => {},
  });
  assert.match(html, /Edit Catatan/);
  assert.match(html, />AC tidak dingin</);
  assert.match(html, />Isi freon</);
  assert.match(html, /Simpan Catatan/);
});

test('WorkOrders.tsx tidak lagi menyalin markup dua sheet ini', () => {
  const page = read('src/pages/WorkOrders.tsx');
  assert.match(page, /<CompletionDialog\b/);
  assert.match(page, /<WorkResultEditorDialog\b/);
  assert.doesNotMatch(page, /aria-labelledby="completion-title"/);
  assert.doesNotMatch(page, /aria-labelledby="work-result-title"/);
  for (const path of ['src/pages/work-orders/CompletionDialog.tsx', 'src/pages/work-orders/WorkResultEditorDialog.tsx']) {
    assert.match(read(path), /<Modal[\s\S]*?fullScreenOnMobile/);
  }
});

const serviceEditorProps = (overrides = {}) => ({
  code: 'FR-134', receiptName: 'FREON R134A',
  master: { type: 'Persediaan', barcode: '899123', categoryName: 'FREON' },
  details: { masterName: 'FREON R134A', unit: 'KALENG', hasBranchStock: true, stock: 15, sellableStock: 7, warehouseLabel: 'Dipilih saat membuat faktur', compatibilities: [] },
  compatibilityLabel: () => '',
  technician: 'ANDI',
  members: [],
  draft: { id: 'S1', qty: '3', price: '150000', description: '' },
  tab: 'details', readOnly: false, priceLocked: false,
  onDraftChange: () => {}, onTabChange: () => {}, onClose: () => {}, onSave: () => {}, onRemove: () => {},
  ...overrides,
});

test('editor rincian menghitung total dari draf dan menampilkan stok bisa dijual', async () => {
  const ServiceEditorDialog = await loadComponent('src/pages/work-orders/ServiceEditorDialog.tsx');
  const html = render(ServiceEditorDialog, serviceEditorProps());
  assert.match(html, /data-wo-service-editor="true"/);
  assert.match(html, /aria-label="Edit rincian FREON R134A"/);
  assert.match(html, /Rp 450\.000/);
  assert.match(html, /Bisa dijual: <b[^>]*>7<\/b>/);
  assert.match(html, />KALENG</);
  assert.match(html, /Hapus Baris/);
  assert.match(html, /Simpan Rincian/);
  assert.match(html, /bg-\[var\(--app-dialog-header\)\]/);
});

test('editor rincian mode lihat: tanpa Hapus/Simpan, tombol menjadi Tutup', async () => {
  const ServiceEditorDialog = await loadComponent('src/pages/work-orders/ServiceEditorDialog.tsx');
  const html = render(ServiceEditorDialog, serviceEditorProps({ readOnly: true }));
  assert.match(html, /mode lihat/);
  assert.doesNotMatch(html, /Hapus Baris/);
  assert.doesNotMatch(html, /Simpan Rincian/);
  assert.match(html, />Tutup</);
});

test('tab Info lainnya menampilkan stok cabang, teknisi, kecocokan, dan isi paket historis', async () => {
  const ServiceEditorDialog = await loadComponent('src/pages/work-orders/ServiceEditorDialog.tsx');
  const html = render(ServiceEditorDialog, serviceEditorProps({
    tab: 'info',
    details: { masterName: 'PAKET SERVIS', unit: 'PAKET', hasBranchStock: true, stock: 15, sellableStock: 7, warehouseLabel: 'Per komponen saat membuat faktur', compatibilities: [{ brandName: 'TOYOTA' }] },
    compatibilityLabel: row => `COCOK ${row.brandName}`,
    members: [{ id: 'M1', code: 'OLI-01', name: 'OLI KOMPRESOR', qty: 1 }],
  }));
  assert.match(html, /Stok cabang <b[^>]*>15 PAKET<\/b>/);
  assert.match(html, />ANDI</);
  assert.match(html, />COCOK TOYOTA</);
  assert.match(html, /Isi Paket/);
  assert.match(html, /OLI-01<\/span> · OLI KOMPRESOR ×1/);
});
