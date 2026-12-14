# Standar Terkunci Modul Work Order

Versi standar: `wo-canonical-2026-12-14`

Versi editor rincian: `wo-item-editor-accurate-2026-12-10`

Dokumen ini menetapkan tampilan dan perilaku Work Order yang aktif saat ini sebagai patokan baku. Penguncian ini tidak membatasi hak akses pengguna. Tujuannya mencegah perubahan tampilan WO secara tidak sengaja saat modul lain diperbaiki.

## Kontrak tampilan

- WO baru, WO yang dibuka, dan WO yang diedit memakai kanvas `Data Baru` yang sama.
- Baris identitas tetap berisi Pelanggan dan Kendaraan di kiri, serta Tanggal, waktu, Ambil, dan Proses di kanan.
- Baris Keluhan berada di bawah identitas tanpa mengubah ukuran field baku.
- Tab dokumen samping menyatu dengan lembar putih dan selalu mulai dari `Rincian`.
- Favorit tertutup secara default dan tertutup kembali saat kehilangan fokus.
- Tabel rincian selalu tampil, termasuk ketika belum ada layanan.
- Panel Sub Total, Diskon, dan Total berada terpisah di bawah kanan tabel.
- Rel aksi kanan mempertahankan urutan Simpan, Cetak, Lampiran, Lain-lain, dan Hapus.
- Warna kanvas, tabel, border, bayangan, jarak, dan ukuran kontrol mengikuti tampilan WO yang telah disetujui.
- Tampilan desktop tidak boleh menambah scroll halaman karena header atau rel aksi bergeser.
- Tab Pembayaran merapatkan ringkasan menjadi dua kolom pada desktop pendek, menyediakan scroll internal pada layar sangat pendek, dan membatasi tinggi daftar riwayat pembayaran agar semua informasi tetap dapat dijangkau.
- Tampilan HP tetap responsif dan tidak mengubah alur transaksi.

Perubahan standar 29 Agustus 2026 disetujui Owner untuk memperbaiki tab Pembayaran yang terpotong pada layar pendek/zoom besar. Perubahan dibatasi pada kepadatan dan scroll internal; alur serta data transaksi tidak berubah.

Perubahan standar 10 Desember 2026 disetujui Owner (versi `wo-canonical-2026-12-10`): panel Sub Total/Diskon/Total memakai komponen bersama `DocumentTotals` (dipakai juga Faktur Penjualan, Faktur Pembelian, dan faktur dari Penerimaan), dan lembar dokumen beserta tab samping memakai `DocumentSheet`. Posisi rel aksi memakai `ui.documentRail`. Satu-satunya perbedaan visual: kotak Diskon WO kini memakai garis pemisah setelah label `Rp`, seragam dengan Faktur. Ukuran, posisi, warna, dan alur lain tidak berubah.

Perubahan standar kedua 10 Desember 2026 disetujui Owner (versi `wo-canonical-2026-12-10b`). Alasan: semua halaman daftar memakai satu header yang sama, dan nama modul yang tampil seragam. Isi perubahan: (1) toolbar daftar WO (`WorkOrderListToolbar.tsx`) kini membungkus `InventoryListToolbar`, sama dengan Penerimaan Barang: rentang tanggal + Filter di baris pertama, + dan muat ulang di kiri, lalu unduh, cetak, kolom, cari, dan jumlah di kanan; (2) ikon tab daftar WO memakai `List`; (3) tombol pemilih kolom memakai gaya `stock-movement-tool-button` dan ikon `SlidersHorizontal`; (4) semua teks tampilan "Work Order" menjadi "Order Kerja" (tombol simpan WO baru: "Simpan Order Kerja"), dijaga `tests/order-kerja-naming.test.mjs`. Label periode kustom di toolbar dihapus karena tanggalnya sudah tampil di kotak rentang. Kanvas editor tidak berubah.

Perubahan standar 14 Desember 2026 atas permintaan Owner (versi `wo-canonical-2026-12-14`), hanya untuk daftar WO di layar HP (lebar sampai 640 px): toolbar menjadi satu baris cari, Filter, +, dan Alat lainnya (muat ulang, unduh, cetak; pengatur kolom disembunyikan karena kartu HP tidak memakainya); rentang tanggal di baris sendiri; Filter tampil sebagai lembar bawah; tombol aksi kartu menjadi 44 px. Desktop dan kanvas editor tidak berubah.

## Kontrak editor rincian barang/jasa

Status bagian ini: **TERKUNCI**. Sebelum mengubah struktur, urutan informasi, ukuran, perilaku tab, atau aturan data di bawah ini, wajib meminta dan memperoleh konfirmasi eksplisit dari Owner/pemilik aplikasi. Tanpa konfirmasi tersebut, perubahan harus dihentikan.

- Modal mempertahankan lebar `max-w-xl`, header biru, footer tindakan, serta dua tab aktif: `Rincian` dan `Info lainnya`.
- Tab `Rincian` mempertahankan urutan Kode, Nama Barang/Jasa, Keterangan baris, Kuantitas dan Satuan, Harga, lalu Total Harga.
- Lebar label adalah 112 px pada layar kecil dan 168 px pada desktop; lebar Satuan 96 px; kontrol utama setinggi 36 px (`h-9`).
- Nama Barang/Jasa berasal dari master dan bersifat hanya baca. Field yang dapat mengubah deskripsi transaksi adalah `Keterangan baris`.
- Kuantitas hanya bilangan bulat, minimum satu. Satuan berasal dari master dan tidak boleh dibuat seolah-olah tersimpan pada baris WO lama.
- Tab `Info lainnya` mempertahankan Barcode, Jenis/Kategori, Gudang/Stok, Penjual/Teknisi, Kecocokan Kendaraan, dan Isi Paket.
- Barcode, kategori, satuan, stok, dan kecocokan kendaraan diberi konteks sebagai data Master Barang & Jasa saat ini.
- Gudang pada WO hanya informasi baca: gudang pengeluaran stok dipilih saat membuat faktur. Jangan menambahkan input gudang semu pada baris WO.
- Isi Paket memakai baris komponen historis yang tersimpan pada WO, bukan menggantinya diam-diam dengan susunan paket master terbaru.
- Tampilan dan perilaku yang sama berlaku pada desktop dan HP.

Perubahan editor rincian 10 Desember 2026 disetujui Owner (versi `wo-item-editor-accurate-2026-12-10`). Alasan: memecah `WorkOrders.tsx` dan membuat perhitungan stok bisa diuji. Isi perubahan: markup dipindah tanpa perubahan struktur, urutan, atau ukuran ke `src/pages/work-orders/ServiceEditorDialog.tsx`; perhitungan satuan, stok, gudang, dan kecocokan kendaraan dipindah ke `src/lib/serviceLineMaster.ts` (diuji di `tests/service-line-master.test.mjs`); warna header memakai token `--app-dialog-header` (biru tua yang sama dengan dialog lain); fokus kembali ke pemicu saat ditutup dan tombol Esc menutup editor bila editor adalah dialog teratas.

Tes pengunci editor rincian tidak boleh dihapus, dilonggarkan, atau diperbarui hanya untuk melewati kegagalan. Setelah Owner menyetujui perubahan, catat alasan dan tanggal persetujuan di dokumen ini, naikkan versi editor rincian, lalu perbarui tes dan implementasi secara bersamaan.

## Kontrak alur

- Perubahan visual tidak boleh mengubah status, stok, faktur, pembayaran, timeline, atau hak akses.
- WO lintas cabang atau tanpa izin edit tetap menggunakan kanvas yang sama dalam keadaan baca saja.
- Setiap perubahan pada standar WO harus disengaja, menaikkan versi standar, memperbarui dokumen ini, dan lulus seluruh pengujian regresi.

## Lokasi markup editor WO

Pada 10 Desember 2026 editor WO dipecah dari `WorkOrders.tsx` ke `src/pages/work-orders/`. Markup, kelas, dan urutannya dipindah apa adanya, jadi versi standar tidak dinaikkan. Tes pengunci tetap memakai regex yang sama. Yang berubah hanya sumber yang dibaca, yaitu `readWorkOrderSources()` atau file komponen.

- Header HP: `WorkOrderEditorMobileHeader.tsx`
- Rail aksi kanan beserta menu Cetak dan Lain-lain: `WorkOrderActionRail.tsx`. Komponen ini mengembalikan fragment, jadi menu tetap diposisikan relatif terhadap form.
- Peringatan mode Semua Cabang: `WorkOrderBranchRequiredNotice.tsx`
- Ringkasan mode diagnosa: `WorkOrderDiagnosisSummary.tsx`. Pembungkus `<div className="space-y-3">` tetap di halaman karena dikunci tes kanvas.
- Baris utama: `WorkOrderPartyFields.tsx` (pelanggan, kendaraan, tanggal desktop), `WorkOrderComplaintActions.tsx` (keluhan, Proses, lampu status), `WorkOrderMobileDateTime.tsx`. Dua yang pertama mengembalikan fragment agar tetap menjadi anak langsung grid.
- Form alasan koreksi pelanggan/kendaraan: `WorkOrderCorrectionReasonForm.tsx`. Kontak kunjungan dan form kontak cepat: `WorkOrderVisitContacts.tsx`. Alasan tanggal mundur tetap satu baris di halaman.
- Tab Rincian: `WorkOrderServicePicker.tsx`, `WorkOrderServiceLines.tsx`, `WorkOrderSummaryFooter.tsx` (keterangan WO, perlakuan tagihan, total), dan `WorkOrderDiagnosisMeasurements.tsx` (LP, HP, suhu saat diagnosa).
- Tab Info lainnya: `WorkOrderInfoPane.tsx`. Tab Estimasi: `WorkOrderEstimatePane.tsx`. Tab Pembayaran: `WorkOrderPaymentPane.tsx`.
- Footer HP: `WorkOrderMobileFooter.tsx`

Uji render setiap komponen ada di `tests/work-order-editor-panes.test.mjs`.

State dan handler editor yang dipindah ke hook (logika saja, tanpa perubahan tampilan, jadi versi tidak dinaikkan):

- Dialog notifikasi, konfirmasi, dan isian teks Accurate: `src/hooks/useAccurateDialogs.tsx` (resolver dari `src/lib/pendingResolver.ts`). Halaman merender `{accurateDialogs}`.
- Catatan teknisi: `work-orders/useWorkOrderWorkNotes.ts` + `src/lib/workOrderNotes.ts`.
- Kontak kunjungan dan kontak cepat: `work-orders/useWorkOrderQuickContact.ts` + `src/lib/workOrderQuickContact.ts`.
- Buka kunci koreksi pelanggan/kendaraan: `work-orders/useCustomerVehicleCorrection.ts`.
- Timeline keuangan WO: `work-orders/useWorkOrderFinancialTimeline.ts` + `workOrderFinancialTimeline.ts`.
- Dialog Penyelesaian dan editor catatan hasil kerja: `work-orders/useWorkOrderCompletion.ts` + `src/lib/workOrderCompletion.ts` (isi awal form, validasi pengukuran, WO Selesai, Gratis / Goodwill). Kontrak `sectionBetween` di `tests/workorder-audit-contract.test.mjs` kini membaca file hook; penanda akhir yang dulu menunjuk fungsi halaman (`const openCompletionModal =`, `const confirmStatusChange =`) diganti batas setara (`} = useWorkOrderCompletion(` dan `return {` hook), dan regex asersinya tidak berubah.

- Penyimpanan template keluhan (localStorage, versi daftar bawaan): `work-orders/useComplaintTemplates.ts` + fungsi baca/tulis di `src/lib/complaintTemplates.ts`. State buka/tutup `const [showComplaintEditor` tetap di halaman karena dikunci tes modal dan penanda `sectionBetween` identitas teknisi.

- Dialog hapus WO (konfirmasi dan pemberitahuan tidak dapat dihapus): `work-orders/useWorkOrderDelete.tsx` + aturan `work-orders/workOrderDelete.ts`. Halaman merender `{deleteDialogs}`. Penanda akhir kontrak `handleSubmit` di `tests/workorder-audit-contract.test.mjs` kini `HANDLE_SUBMIT_END` (pemanggilan hook, tepat di tempat `const handleDelete =` dulu), dan isi yang diperiksa tetap sama.

- Teks, fokus, dan indikator pencarian layanan: `work-orders/useWorkOrderServiceSearch.ts`. Penutupan panel Quick Select saat klik/fokus keluar atau Escape: hook umum `src/hooks/useDismissOnOutside.ts` (berbasis ref dan `focusin`, beda dengan `useOutsideDismiss` yang berbasis selector). `const [showQuickServices…] = useState(false)`, `quickServicesRef`, dan `setShowQuickServices(false)` di awal `handleOpenModal` tetap di halaman karena dikunci tes kanvas. Uji fungsi murni dan kontrak hook ada di `tests/work-order-editor-state.test.mjs`.

## Pemeriksaan wajib

Jalankan `npm run check` dan `npm run build`. Tes `modul WO dikunci pada kontrak tampilan kanvas baku` dan `editor rincian layanan WO terkunci dan wajib dikonfirmasi sebelum berubah` harus tetap lulus sebelum perubahan dipublikasikan.
