import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadComponent, render } from './helpers/render-component.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const page = () => read('src/pages/WorkOrders.tsx');
const noop = () => {};
const yes = () => true;

const wo = { id: 'WO-1', woNumber: 'WO-001', status: 'Selesai', branchId: 'BR-1', total: 350000, services: [] };
const invoice = { id: 'INV-1', invoiceNumber: 'C26001', total: 350000, payment: 350000, status: 'Lunas', date: '2026-12-10' };
const payment = { id: 'PAY-1', paymentNumber: 'BKM-001', amount: 350000, date: '2026-12-10', paymentMethod: 'Tunai', accountName: 'Kas', createdByName: 'Kasir' };
const paymentProps = (overrides = {}) => ({
  editingWO: wo, financialTimelineLoading: false, hasPermission: yes, canEditWorkOrderInActiveBranch: yes,
  handleOpenInvoiceFromEditor: noop, openCustomerPayments: noop,
  financialTimeline: { woId: 'WO-1', invoice, payments: [payment], paymentAudits: [], canViewPayments: true }, ...overrides,
});

test('panel Pembayaran WO: faktur lunas menampilkan ringkasan, riwayat, dan cap LUNAS', async () => {
  const Pane = await loadComponent('src/pages/work-orders/WorkOrderPaymentPane.tsx');
  const html = render(Pane, paymentProps());
  assert.match(html, /data-wo-payment-pane/);
  assert.match(html, />C26001</);
  assert.match(html, /BKM-001/);
  assert.match(html, /Tunai · Kas/);
  assert.match(html, /aria-label="Faktur lunas"/);
  assert.doesNotMatch(html, /\+ Pembayaran/, 'faktur lunas tidak menawarkan pembayaran baru');
});

test('panel Pembayaran WO: memuat, belum ada faktur, piutang, dan tanpa hak lihat pembayaran', async () => {
  const Pane = await loadComponent('src/pages/work-orders/WorkOrderPaymentPane.tsx');
  assert.match(render(Pane, paymentProps({ financialTimelineLoading: true })), /Memuat faktur dan pembayaran/);
  const noInvoice = render(Pane, paymentProps({ financialTimeline: { woId: 'WO-1', invoice: null, payments: [], paymentAudits: [], canViewPayments: true } }));
  assert.match(noInvoice, /WO ini belum memiliki faktur penjualan/);
  assert.match(noInvoice, />Buat Faktur</);
  const otherWo = render(Pane, paymentProps({ financialTimeline: { woId: 'WO-9', invoice, payments: [], paymentAudits: [], canViewPayments: true } }));
  assert.match(otherWo, /belum memiliki faktur/, 'data faktur WO lain tidak dipakai');
  const partial = render(Pane, paymentProps({ financialTimeline: { woId: 'WO-1', invoice: { ...invoice, payment: 100000, status: 'Belum Lunas' }, payments: [], paymentAudits: [], canViewPayments: false } }));
  assert.match(partial, /Rp 250\.000/);
  assert.match(partial, /\+ Pembayaran/);
  assert.match(partial, /tidak memiliki hak akses untuk melihat rincian pembayaran/);
  assert.doesNotMatch(partial, /aria-label="Faktur lunas"/);
});

test('panel Estimasi WO menampilkan baris induk saja dan total', async () => {
  const Pane = await loadComponent('src/pages/work-orders/WorkOrderEstimatePane.tsx');
  const services = [{ id: 's1', name: 'Paket Servis', qty: 1, price: 300000 }, { id: 's2', name: 'Anggota', qty: 1, price: 0, member: true }, { id: 's3', name: 'Oli', qty: 2, price: 25000 }];
  const html = render(Pane, { formData: { services }, totalServices: 350000, isPackageMemberService: line => Boolean(line.member), serviceReceiptName: line => line.name });
  assert.match(html, /Biaya \/ Estimasi/);
  assert.match(html, />Paket Servis</);
  assert.doesNotMatch(html, />Anggota</);
  assert.match(html, /Rp 50\.000/);
  assert.match(html, /Total Estimasi<\/span><strong[^>]*>Rp 350\.000/);
  const empty = render(Pane, { formData: { services: [] }, totalServices: 0, isPackageMemberService: () => false, serviceReceiptName: line => line.name });
  assert.match(empty, /Belum ada layanan atau barang/);
});

test('editor WO memakai panel Pembayaran dan Estimasi terpisah', () => {
  const source = page();
  assert.match(source, /\{documentTab === 'payment' && \(\s*<WorkOrderPaymentPane/);
  assert.match(source, /\{documentTab === 'estimate' && \(\s*<WorkOrderEstimatePane/);
  assert.doesNotMatch(source, /Riwayat Pembayaran/);
  assert.doesNotMatch(source, /Biaya \/ Estimasi/);
});

const infoForm = {
  technicianId: 'U1', technicianName: 'Andi', assistantTechnicianIds: ['U2'], assistantTechnicianNames: ['Budi'], status: 'Proses',
  diagnosisLp: 35, diagnosisHp: 180, diagnosisTemperature: 12, finalLp: undefined, finalHp: undefined, finalTemperature: undefined, estimatedDurationMinutes: 120,
};
const infoProps = (overrides = {}) => ({
  editingWO: { ...wo, status: 'Proses' }, data: { branches: [{ id: 'BR-1', name: 'CABANG PALU' }] }, infoBranchId: 'BR-1', formData: infoForm, setFormData: noop,
  eligibleTechnicians: [{ id: 'U1', name: 'Andi', roleName: 'Teknisi' }, { id: 'U2', name: 'Budi', roleName: 'Teknisi' }],
  assignedAssistantTechnicians: [{ id: 'U2', name: 'Budi' }], infoPanelLocked: false, infoPanelInvoiceLocked: false,
  infoMobilePane: 'notes', setInfoMobilePane: noop, financialTimelineLoading: false,
  workNoteEntries: [{ id: 'n1', at: '2026-12-10T10:00:00', author: 'Andi', text: 'Kompresor bocor halus' }], workNoteDraft: '', setWorkNoteDraft: noop,
  workNoteError: '', setWorkNoteError: noop, workNoteModalOpen: false, setWorkNoteModalOpen: noop, isAddingWorkNote: false, addWorkNote: async () => {},
  workOrderAuditTimeline: () => [{ at: '2026-12-10T09:00:00', title: 'WO diregister', description: 'Input Admin', tone: 'bg-blue-600' }], ...overrides,
});

test('panel Info lainnya WO: identitas, teknisi, pengukuran, catatan, dan timeline', async () => {
  const Pane = await loadComponent('src/pages/work-orders/WorkOrderInfoPane.tsx');
  const html = render(Pane, infoProps());
  assert.match(html, /data-wo-info-panel/);
  assert.match(html, />WO-001</);
  assert.match(html, />CABANG PALU</);
  assert.match(html, />2 teknisi</);
  assert.match(html, /Andi · Teknisi/);
  assert.match(html, />Budi</);
  assert.match(html, /value="180"/);
  assert.match(html, /value="2"/, 'estimasi 120 menit tampil 2 jam');
  assert.match(html, /Kompresor bocor halus/);
  assert.match(html, />1 catatan</);
  assert.match(html, /WO diregister/);
  assert.match(html, />1 aktivitas</);
  assert.doesNotMatch(html, /role="dialog"/);
});

test('panel Info lainnya WO: terkunci setelah faktur, draf tanpa timeline, dialog catatan', async () => {
  const Pane = await loadComponent('src/pages/work-orders/WorkOrderInfoPane.tsx');
  const locked = render(Pane, infoProps({ infoPanelLocked: true, infoPanelInvoiceLocked: true }));
  assert.match(locked, /Terkunci setelah faktur/);
  assert.match(render(Pane, infoProps()), /<\/svg>Catatan<\/button>/, 'tombol tambah catatan tampil saat tidak terkunci');
  assert.doesNotMatch(locked, /<\/svg>Catatan<\/button>/, 'tombol tambah catatan disembunyikan saat terkunci');
  assert.match(render(Pane, infoProps({ editingWO: null })), /Timeline tersedia setelah WO diregister/);
  const modal = render(Pane, infoProps({ workNoteModalOpen: true, workNoteDraft: 'Cek ulang' }));
  assert.match(modal, /role="dialog"[^>]*aria-labelledby="wo-note-modal-title"/);
  assert.match(modal, />9\/5000</);
});

test('editor WO memakai panel Info lainnya terpisah', () => {
  assert.match(page(), /\{documentTab === 'info' && \(\s*<WorkOrderInfoPane/);
  assert.doesNotMatch(page(), /data-wo-technician-panel/);
});

const footerProps = (overrides = {}) => ({
  editingWO: { ...wo, status: 'Proses' }, formData: { services: [{ id: 's1' }, { id: 's2', packageMember: true }], billingTreatment: 'normal' }, totalServices: 350000,
  isPackageMemberService: service => Boolean(service.packageMember), workOrderViewOnly: false, canEditWorkOrderInActiveBranch: yes, hasPermission: yes,
  mobileProcessMenuOpen: false, setMobileProcessMenuOpen: noop, requestCloseEditor: async () => true, requestStartProcessing: noop, requestStatusChange: noop,
  openCompletionModal: noop, handleOpenInvoiceFromEditor: noop, handleReopenCompletedWorkOrder: async () => {}, setLostSalesFollowUp: noop,
  diagnosisMode: false, diagnosisSubmitAction: { current: 'save' }, handleSubmit: async () => {}, infoPanelLocked: false, editorHasUnsavedChanges: true, isAutoRegistering: false, ...overrides,
});

test('footer mobile editor WO: ringkasan, menu proses, dan tombol simpan', async () => {
  const Footer = await loadComponent('src/pages/work-orders/WorkOrderMobileFooter.tsx');
  const html = render(Footer, footerProps());
  assert.match(html, /data-wo-mobile-footer/);
  assert.match(html, />1 item</, 'anggota paket tidak dihitung');
  assert.match(html, /Rp 350\.000/);
  assert.match(html, />Tutup</);
  assert.match(html, /data-wo-mobile-process/);
  assert.match(html, /Simpan &amp; Tutup/);
  assert.doesNotMatch(html, /Selesaikan|Tutup menu proses/, 'menu proses tertutup');
  const open = render(Footer, footerProps({ mobileProcessMenuOpen: true }));
  assert.match(open, /aria-label="Tutup menu proses"/);
  const saved = render(Footer, footerProps({ editorHasUnsavedChanges: false }));
  assert.match(saved, /data-wo-mobile-save[^>]*disabled=""/);
});

test('footer mobile editor WO: WO baru dan WO berfaktur', async () => {
  const Footer = await loadComponent('src/pages/work-orders/WorkOrderMobileFooter.tsx');
  const fresh = render(Footer, footerProps({ editingWO: null }));
  assert.match(fresh, />Batal</);
  assert.match(fresh, />Register</);
  assert.doesNotMatch(fresh, /data-wo-mobile-process/);
  const invoiced = render(Footer, footerProps({ editingWO: { ...wo, invoiceId: 'INV-1' } }));
  assert.doesNotMatch(invoiced, /data-wo-mobile-process/);
  assert.match(invoiced, /data-wo-mobile-save[^>]*disabled=""/);
});

test('editor WO memakai footer mobile terpisah', () => {
  assert.match(page(), /<WorkOrderMobileFooter/);
  assert.doesNotMatch(page(), /data-wo-mobile-footer/);
});

const pickerItem = (id, name, extra = {}) => ({ id, code: id.toUpperCase(), name, barcode: '', receiptDescription: '', categoryName: 'Jasa', isQuickService: false, ...extra });
const pickerProps = (overrides = {}) => ({
  editingWO: wo, formData: { services: [{ id: 's1' }] }, isPackageMemberService: () => false, customerVehicleReady: true, isAutoRegistering: false,
  availableServiceItems: [pickerItem('j1', 'Isi Freon', { isQuickService: true }), pickerItem('j2', 'Kuras Evaporator')],
  isItemAdded: id => id === 'j1', compatibilityBadge: item => item.id === 'j2' ? { label: 'Cocok', className: 'bg-emerald-100' } : null,
  hasPermission: yes, isServiceSearching: false, serviceSearch: '', serviceSearchFocused: false, setServiceSearch: noop, setServiceSearchFocused: noop,
  setShowQuickAddItem: noop, showQuickServices: false, toggleQuickServices: noop, selectQuickService: noop, handleUseItem: async () => {}, quickServicesRef: { current: null }, ...overrides,
});

test('pemilih layanan WO: pencarian, hasil, favorit, dan status register', async () => {
  const Picker = await loadComponent('src/pages/work-orders/WorkOrderServicePicker.tsx');
  const idle = render(Picker, pickerProps());
  assert.match(idle, /placeholder="Cari\/Pilih Barang dan Jasa"/);
  assert.match(idle, />1 item</);
  assert.doesNotMatch(idle, /Kuras Evaporator/, 'hasil tersembunyi tanpa fokus pencarian');
  const results = render(Picker, pickerProps({ serviceSearch: 'kuras', serviceSearchFocused: true }));
  assert.match(results, /Kuras Evaporator/);
  assert.match(results, />Cocok</);
  assert.doesNotMatch(results, /Isi Freon/);
  const quick = render(Picker, pickerProps({ showQuickServices: true }));
  assert.match(quick, /Isi Freon/);
  assert.match(quick, /Sembunyikan Quick Select/);
  const fresh = render(Picker, pickerProps({ editingWO: null }));
  assert.match(fresh, /Register WO terlebih dahulu untuk menambah barang\/jasa/);
  assert.match(fresh, />1 Barang\/Jasa</);
  assert.doesNotMatch(render(Picker, pickerProps({ hasPermission: () => false })), />Baru</);
});

const lineService = (id, extra = {}) => ({ id, code: id.toUpperCase(), name: id, qty: 1, price: 100000, subtotal: 100000, ...extra });
const linesProps = (overrides = {}) => ({
  formData: { services: [lineService('pk', { qty: 1, subtotal: 300000, price: 300000, header: true }), lineService('m1', { member: true }), lineService('j9')] },
  isPackageHeaderService: service => Boolean(service.header), isPackageMemberService: service => Boolean(service.member),
  openServiceEditor: noop, selectedServiceId: 'j9', serviceReceiptName: service => `Nama ${service.id}`, serviceItemCode: service => service.code, serviceBarcodeOrCode: service => `BC-${service.id}`, ...overrides,
});

test('daftar baris layanan WO: mobile dan tabel desktop dengan paket', async () => {
  const Lines = await loadComponent('src/pages/work-orders/WorkOrderServiceLines.tsx');
  const html = render(Lines, linesProps());
  assert.match(html, /data-wo-mobile-service-list/);
  assert.match(html, /data-wo-items-table/);
  assert.match(html, /Nama pk/);
  assert.match(html, /Harga Paket/);
  assert.match(html, /M1<\/span> · Nama m1/, 'anggota paket tampil di bawah header');
  assert.match(html, /BC-j9/);
  assert.match(html, /outline-blue-400/, 'baris terpilih disorot');
  assert.doesNotMatch(html, /Belum ada layanan atau barang/);
  assert.match(render(Lines, linesProps({ formData: { services: [] } })), /Belum ada layanan atau barang/);
});

test('tab Rincian WO memakai pemilih layanan dan daftar baris terpisah', () => {
  assert.match(page(), /\{showServiceForm && \(\s*<WorkOrderServicePicker/);
  assert.match(page(), /<WorkOrderServiceLines/);
  assert.doesNotMatch(page(), /data-wo-items-table|false && showServiceForm/);
});

const complaintProps = (overrides = {}) => ({
  editingWO: { ...wo, status: 'Register' }, workOrderViewOnly: false, canEditWorkOrderInActiveBranch: yes, hasPermission: yes,
  formData: { description: 'AC kurang dingin', services: [{ id: 's1' }], billingTreatment: 'normal' }, setFormData: noop, totalServices: 350000,
  complaintTemplates: ['AC kurang dingin', 'AC berisik'], openComplaintEditor: noop, statusColors: { Register: 'bg-blue-100' }, statusLampColors: { Register: 'bg-blue-500' },
  requestStartProcessing: noop, requestStatusChange: noop, openCompletionModal: noop, handleOpenInvoiceFromEditor: noop, handleReopenCompletedWorkOrder: async () => {}, setLostSalesFollowUp: noop,
  ...overrides,
});

test('keluhan dan aksi Proses editor WO desktop', async () => {
  const Block = await loadComponent('src/pages/work-orders/WorkOrderComplaintActions.tsx');
  const html = render(Block, complaintProps());
  assert.match(html, /Keluhan customer/);
  assert.match(html, /data-wo-inline-actions/);
  assert.match(html, /data-wo-status-lamp/);
  assert.match(html, /<summary[^>]*>Proses/);
  const fresh = render(Block, complaintProps({ editingWO: null }));
  assert.match(fresh, /title="Register WO terlebih dahulu"/);
  assert.doesNotMatch(fresh, /data-wo-status-lamp/);
  const viewOnly = render(Block, complaintProps({ workOrderViewOnly: true }));
  assert.doesNotMatch(viewOnly, /<summary/);
});

test('tanggal dan waktu WO mobile: terkunci dan terbuka', async () => {
  const Block = await loadComponent('src/pages/work-orders/WorkOrderMobileDateTime.tsx');
  const props = { formData: { date: '2026-12-10', transactionTime: '09:30' }, setFormData: noop, woDateUnlocked: false, setWoDateUnlocked: noop, hasPermission: yes, showAccurateNotice: noop };
  const locked = render(Block, props);
  assert.match(locked, /Tanggal &amp; Waktu/);
  assert.match(locked, /disabled=""[^>]*aria-label="Waktu WO"/, 'waktu terkunci sebelum dibuka');
  assert.match(locked, /value="09:30"/);
  assert.match(locked, /aria-label="Buka tanggal dan waktu mundur"/);
  const open = render(Block, { ...props, woDateUnlocked: true });
  assert.match(open, /aria-label="Kunci tanggal dan waktu WO"/);
});

test('field pelanggan, kendaraan, dan tanggal desktop WO dipindah utuh', () => {
  const party = read('src/pages/work-orders/WorkOrderPartyFields.tsx');
  assert.match(party, /data-wo-registered-identity/);
  assert.match(party, /<CustomerPicker/);
  assert.match(party, /<VehiclePicker/);
  assert.match(party, /aria-label="Waktu WO desktop"/);
  assert.match(party, /return \(\s*<>/, 'anak grid tetap langsung di grid melalui fragment');
});

test('baris identitas editor WO memakai tiga komponen terpisah', () => {
  assert.match(page(), /<WorkOrderPartyFields/);
  assert.match(page(), /\{!isAutoRegisteredDraft && \(\s*<WorkOrderComplaintActions/);
  assert.match(page(), /<WorkOrderMobileDateTime/);
  assert.doesNotMatch(page(), /data-wo-inline-actions|data-wo-registered-identity|<CustomerPicker/);
});

const mobileHeaderProps = (overrides = {}) => ({
  editingWO: { ...wo, status: 'Proses', technicianName: 'Andi' }, diagnosisMode: false, formData: { technicianName: '' },
  data: { branches: [{ id: 'BR-1', name: 'CABANG PALU' }] }, resolveBranchId: () => 'BR-1', selectedBranchLabel: 'Cabang aktif',
  statusLabel: status => `Label ${status}`, statusLampColors: { Proses: 'bg-amber-500' }, requestCloseEditor: async () => true, printEditorWorkOrder: noop, printEditorQuotation: noop, shareWorkOrderToWhatsApp: noop, copyWorkOrder: async () => {}, ...overrides,
});

test('header mobile editor WO: identitas, konteks cabang/teknisi, dan bilah tab', async () => {
  const Header = await loadComponent('src/pages/work-orders/WorkOrderEditorMobileHeader.tsx');
  const html = render(Header, mobileHeaderProps());
  assert.match(html, /data-wo-mobile-identity/);
  assert.match(html, />WO-001</);
  assert.match(html, /data-wo-mobile-status-lamp/);
  assert.match(html, />CABANG PALU</);
  assert.match(html, />Andi</);
  assert.match(html, /Rincian WO/);
  assert.match(html, /aria-label="Cetak dan bagikan"/);
  assert.doesNotMatch(html, /Bagikan lewat WhatsApp/, 'menu cetak tertutup sampai dibuka');
  const fresh = render(Header, mobileHeaderProps({ editingWO: null, resolveBranchId: () => 'BR-X' }));
  assert.match(fresh, />Register Baru</);
  assert.match(fresh, />Cabang aktif</);
  assert.match(fresh, /Data Baru/);
  assert.match(render(Header, mobileHeaderProps({ diagnosisMode: true })), /DIAGNOSA WO-001/);
});

test('editor WO memakai header mobile terpisah', () => {
  assert.match(page(), /<WorkOrderEditorMobileHeader/);
  assert.doesNotMatch(page(), /data-wo-mobile-identity/);
});

const railProps = (overrides = {}) => ({
  editingWO: { ...wo, status: 'Register' }, workOrderViewOnly: false, editorHasUnsavedChanges: true, isAutoRegistering: false,
  diagnosisSubmitAction: { current: 'save' }, handleSubmit: async () => {}, openActionRailMenu: '', setOpenActionRailMenu: noop,
  canShowAdminRowActions: true, canDeleteEditingWorkOrder: true, handleDelete: noop, printEditorWorkOrder: noop, printEditorQuotation: noop,
  shareWorkOrderToWhatsApp: noop, setDocumentTab: noop, hasPermission: yes, canEditWorkOrderInActiveBranch: yes,
  customerVehicleCorrectionUnlocked: false, setShowCustomerVehicleCorrectionForm: noop, copyWorkOrder: async () => {}, ...overrides,
});

test('rail aksi editor WO: menu cetak dan lain-lain', async () => {
  const Rail = await loadComponent('src/pages/work-orders/WorkOrderActionRail.tsx');
  const closed = render(Rail, railProps());
  assert.match(closed, /aria-label="Aksi Order Kerja"/);
  assert.doesNotMatch(closed, /Tutup menu aksi/);
  const print = render(Rail, railProps({ openActionRailMenu: 'print' }));
  assert.match(print, /Cetak Estimasi \(A4\)/);
  assert.match(print, /Bagikan Order Kerja/);
  const more = render(Rail, railProps({ openActionRailMenu: 'more' }));
  assert.match(more, />Info lainnya</);
  assert.match(more, /Salin ringkasan WO/);
  assert.doesNotMatch(render(Rail, railProps({ openActionRailMenu: 'more', editingWO: null })), /Salin ringkasan WO/);
});

test('blok kecil kepala editor WO: cabang wajib, ringkasan diagnosa, alasan koreksi', async () => {
  const Notice = await loadComponent('src/pages/work-orders/WorkOrderBranchRequiredNotice.tsx');
  assert.match(render(Notice, {}), /Pilih cabang aktif dulu/);
  const Diag = await loadComponent('src/pages/work-orders/WorkOrderDiagnosisSummary.tsx');
  const diag = render(Diag, { editingWO: { ...wo, customerName: 'Budi', date: '2026-12-10', vehicleInfo: 'Avanza', plateNumber: 'DN 1 A', description: 'AC panas' }, selectedCustomer: null, customerPhoneForWO: () => '0811' });
  assert.match(diag, />Budi</);
  assert.match(diag, />0811</);
  assert.match(diag, />DN 1 A</);
  assert.match(diag, />AC panas</);
  const Correction = await loadComponent('src/pages/work-orders/WorkOrderCorrectionReasonForm.tsx');
  const empty = render(Correction, { customerVehicleCorrectionReason: '', setCustomerVehicleCorrectionReason: noop, setCustomerVehicleCorrectionUnlocked: noop, setShowCustomerVehicleCorrectionForm: noop });
  assert.match(empty, /placeholder="Alasan koreksi customer\/kendaraan \*"/);
  assert.match(empty, /disabled=""[^>]*>Aktifkan Koreksi/);
});

test('kontak kunjungan WO: pilihan kontak dan form kontak cepat', async () => {
  const Contacts = await loadComponent('src/pages/work-orders/WorkOrderVisitContacts.tsx');
  const props = {
    formData: { driverContactId: 'P2' }, selectedCustomer: { id: 'C1', primaryContactId: 'P1' }, primaryContact: { id: 'P1', name: 'Andi' },
    selectedCustomerPeople: [{ id: 'P1', name: 'Andi' }, { id: 'P2', name: 'Supri', relationshipLabel: 'Supir' }],
    selectVisitContact: noop, deleteQuickContact: async () => {}, quickContactDeletingId: '', showQuickContact: false,
    quickContact: { name: '', phone: '', description: '' }, setQuickContact: noop, cancelQuickContact: noop, saveQuickContact: async () => {}, quickContactSaving: false,
  };
  const html = render(Contacts, props);
  assert.match(html, /★ Andi/);
  assert.match(html, />Supri</);
  assert.match(html, /aria-label="Hapus kontak Supri"/);
  assert.doesNotMatch(html, /aria-label="Hapus kontak Andi"/, 'kontak utama tidak bisa dihapus di sini');
  assert.doesNotMatch(html, /Nama kontak \*/);
  assert.match(render(Contacts, { ...props, showQuickContact: true }), /placeholder="Nama kontak \*"/);
});

test('kaki tab Rincian WO: keterangan, perlakuan tagihan, total, dan pengukuran diagnosa', async () => {
  const Footer = await loadComponent('src/pages/work-orders/WorkOrderSummaryFooter.tsx');
  const html = render(Footer, { editingWO: wo, formData: { quotationNote: 'Garansi 1 bulan', billingTreatment: 'normal', services: [] }, setFormData: noop, serviceEditorReadOnly: false, totalServices: 350000 });
  assert.match(html, /Keterangan WO \/ Estimasi/);
  assert.match(html, />Garansi 1 bulan</);
  assert.match(html, /data-wo-total-summary/);
  const Measure = await loadComponent('src/pages/work-orders/WorkOrderDiagnosisMeasurements.tsx');
  const m = render(Measure, { formData: { diagnosisLp: 30, diagnosisHp: 170, diagnosisTemperature: 8 }, setFormData: noop });
  assert.match(m, /value="170"/);
  assert.match(m, /Suhu \(°C\)/);
});

test('editor WO memakai komponen sisa kepala dan kaki', () => {
  for (const name of ['WorkOrderActionRail', 'WorkOrderBranchRequiredNotice', 'WorkOrderDiagnosisSummary', 'WorkOrderCorrectionReasonForm', 'WorkOrderVisitContacts', 'WorkOrderSummaryFooter', 'WorkOrderDiagnosisMeasurements']) {
    assert.match(page(), new RegExp(`<${name}(?![A-Za-z])`), name);
  }
  assert.doesNotMatch(page(), /<AccurateFormActionRail|wo-quotation-note|Alasan koreksi customer/);
});

test('footer mobile editor WO: satu aksi utama sesuai status', async () => {
  const Footer = await loadComponent('src/pages/work-orders/WorkOrderMobileFooter.tsx');
  const register = render(Footer, footerProps({ editingWO: { ...wo, status: 'Register' } }));
  assert.match(register, /data-wo-mobile-primary[^>]*>Dikerjakan</);
  const noServices = render(Footer, footerProps({ editingWO: { ...wo, status: 'Register' }, formData: { services: [], billingTreatment: 'normal' }, totalServices: 0 }));
  assert.match(noServices, /data-wo-mobile-primary[^>]*disabled=""/);
  assert.match(render(Footer, footerProps()), /data-wo-mobile-primary[^>]*>Tandai Selesai</);
  assert.match(render(Footer, footerProps({ editingWO: { ...wo, status: 'Selesai' } })), /data-wo-mobile-primary[^>]*>Buat Faktur</);
  assert.doesNotMatch(render(Footer, footerProps({ editingWO: null })), /data-wo-mobile-primary/);
  assert.doesNotMatch(render(Footer, footerProps({ hasPermission: () => false, editingWO: { ...wo, status: 'Selesai' } })), /data-wo-mobile-primary/);
});

test('Dikerjakan tanpa teknisi membuka pemilih teknisi dan melanjutkan otomatis', () => {
  const source = page();
  assert.match(source, /if \(!technicianId && useEditorDraft\) \{\s*setTechnicianPickOpen\(true\);\s*return;/);
  assert.match(source, /pickTechnicianAndStart/);
  assert.match(source, /<TechnicianPickDialog technicians=\{eligibleTechnicians\}/);
});
