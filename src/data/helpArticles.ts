export type HelpSection = {
  title: string;
  paragraphs?: string[];
  steps?: string[];
  rules?: string[];
};

export type HelpArticle = {
  id: string;
  category: string;
  title: string;
  summary: string;
  keywords: string[];
  route?: string;
  sources?: Array<{ label: string; url: string }>;
  updatedAt: string;
  sections: HelpSection[];
};

export const helpCategories = [
  "Mulai Menggunakan",
  "Servis & WO",
  "Penjualan",
  "Pembelian",
  "Persediaan",
  "Kas & Bank",
  "Laporan",
  "Administrasi",
] as const;

export const helpArticles: HelpArticle[] = [
  {
    id: 'pemakaian-barang', category: 'Persediaan', title: 'Pemakaian Barang',
    summary: 'Catat barang dan jumlah yang dipakai untuk operasional cabang beserta riwayat stoknya.',
    keywords: ['bahan', 'pemakaian', 'operasional', 'biaya', 'hpp', 'gudang'], route: '/item-usages', updatedAt: '2026-11-16',
    sections: [
      { title: 'Mencatat pemakaian', steps: ['Pilih cabang aktif, buka Persediaan → Pemakaian Barang, lalu Data Baru.', 'Isi tanggal dan gudang. Pilih barang, masukkan Jumlah Dipakai, lalu Lanjut.', 'Buka Info lainnya, lalu isi Keperluan dan Penanggung Jawab. Akun biaya otomatis mengikuti pemetaan cabang dari gudang.', 'Simpan Draft untuk melanjutkan nanti, atau Simpan & Posting untuk langsung mencatat stok dan biaya.'] },
      { title: 'Stok dan pencatatan', rules: ['Formulir, daftar, rincian, dan cetakan pemakaian hanya menampilkan barang serta kuantitas, tanpa HPP atau nilai pemakaian. Nilai persediaan dihitung otomatis oleh sistem untuk pembukuan.', 'Draft belum mengubah stok atau jurnal. Posting memeriksa kembali stok dan mencatat pemakaian.', 'Jumlah dipakai mengikuti satuan master barang dan harus bilangan bulat. Jika data persediaan belum siap untuk posting, hubungi administrator.', 'Cabang mengikuti gudang. Administrator mengatur Akun Biaya Pemakaian per cabang pada Pengaturan → Pemetaan Kas Cabang.', 'Barang yang sudah dibebankan melalui faktur penjualan tidak perlu dicatat lagi sebagai pemakaian operasional.'] },
      { title: 'Koreksi dan pembatalan', rules: ['Draft dapat diedit atau dihapus sesuai hak akses.', 'Pemakaian Diposting dapat dibatalkan dengan alasan. Stok dan jurnal dibalik sekali; dokumen asli tetap tersimpan.', 'Dokumen yang berubah di perangkat lain harus dimuat ulang sebelum diedit atau diproses.', 'Hak lihat, buat, edit Draft, posting, pembatalan, dan hapus Draft diatur pada Pengguna & Akses.'] },
    ],
  },
  {
    id: "pilih-cabang-dan-hak-akses",
    category: "Mulai Menggunakan",
    title: "Memilih Cabang dan Memahami Hak Akses",
    summary: "Cabang aktif menentukan lokasi transaksi dan data yang dapat dilihat pengguna.",
    keywords: ["cabang", "akses", "role", "semua cabang", "login"],
    updatedAt: "20 Agustus 2026",
    sections: [
      { title: "Tujuan", paragraphs: ["Gunakan cabang aktif agar transaksi, stok, kas, dan laporan tercatat pada lokasi yang benar."] },
      { title: "Cara pakai", steps: ["Pilih cabang dari pemilih cabang di bagian atas aplikasi.", "Gunakan Semua Cabang hanya untuk melihat gabungan data atau laporan.", "Sebelum membuat transaksi, pilih satu cabang tertentu."] },
      { title: "Aturan", rules: ["Pembuatan transaksi diblokir ketika posisi masih Semua Cabang.", "Menu dan tindakan mengikuti hak akses role pengguna.", "Pengguna hanya dapat membuka cabang yang diberikan kepadanya."] },
    ],
  },
  {
    id: "alur-order-kerja",
    category: "Servis & WO",
    title: "Alur Order Kerja dari Register sampai Selesai",
    summary: "Urutan operasional servis: Register, Dikerjakan, lalu Selesai atau Lost Sales.",
    keywords: ["wo", "order kerja", "register", "dikerjakan", "selesai", "servis"],
    route: "/workorders",
    updatedAt: "25 Agustus 2026",
    sections: [
      { title: "Alur kerja", steps: ["Buat WO dengan memilih pelanggan, kendaraan, keluhan, cabang, dan waktu kedatangan.", "Saat Register, lakukan pemeriksaan dan tambahkan layanan atau barang beserta estimasinya.", "Pada tab Info lainnya, pilih Teknisi Utama, tambahkan Teknisi Pendamping bila ada, lalu pisahkan Komentar/Diagnosis Keluhan dari Hasil Kerja.", "Setelah pelanggan menyetujui pekerjaan dan harga, ubah menjadi Dikerjakan.", "Tambahkan pekerjaan aktual bila diperlukan, isi Hasil Kerja, lalu tandai Selesai.", "Buat faktur berdasarkan pekerjaan dan barang final. Faktur serta pembayaran terkait dapat diperiksa pada tab Pembayaran WO."] },
      { title: "Aturan", rules: ["Keluhan wajib dipilih sebelum WO dibuat.", "Status Dikerjakan memerlukan minimal satu layanan/barang, estimasi lebih dari Rp0, dan Teknisi Utama.", "WO Selesai wajib memiliki hasil pengukuran lengkap atau Hasil Kerja; Keterangan Internal tidak menggantikannya.", "WO tidak memotong stok. Stok barang berkurang ketika faktur penjualan dibuat.", "Status pekerjaan dan status pembayaran adalah dua hal terpisah.", "Tab Pembayaran hanya menampilkan transaksi faktur dan pembayaran yang benar-benar tercatat pada ledger."] },
      { title: "Perlu Tindakan", steps: ["Klik lonceng di header atau pilih Butuh Tindakan pada Filter Order Kerja.", "Selesaikan Register Mengambang menjadi Dikerjakan atau Lost Sales.", "Tuntaskan pekerjaan Dikerjakan Terlambat.", "Buat faktur untuk WO yang sudah Selesai.", "Proses pembayaran untuk faktur yang belum lunas."], rules: ["Register hanya antrean sementara pada hari transaksi dan otomatis ditutup menjadi Lost Sales setelah pukul 17.30 jika belum dikerjakan.", "Penutupan otomatis tetap menyimpan alasan wajib: Diagnosa tidak dikerjakan sampai akhir hari.", "Segitiga kuning menandai tindak lanjut administrasi dan tanda seru merah menandai keterlambatan operasional.", "Badge lonceng, filter, dan kolom Perhatian memakai sumber perhitungan yang sama serta mengikuti cabang aktif."] },
    ],
  },
  {
    id: "lost-sales-dan-lanjutkan-wo",
    category: "Servis & WO",
    title: "Lost Sales dan Melanjutkan WO Lama",
    summary: "Catat pekerjaan yang tidak dilanjutkan tanpa kehilangan histori penawaran.",
    keywords: ["lost sales", "batal", "lanjutkan", "alasan"],
    route: "/workorders",
    updatedAt: "20 Agustus 2026",
    sections: [
      { title: "Cara pakai", steps: ["Buka WO yang tidak dilanjutkan.", "Pilih Batalkan atau Lost Sales.", "Pilih alasan dan isi catatan jika diwajibkan.", "Saat pelanggan kembali, pilih Tindak Lanjut pada WO asal untuk membuat WO baru. Nomor kedua WO dapat dibuka dari Timeline WO."] },
      { title: "Aturan", rules: ["WO yang sudah mempunyai faktur tidak dapat dijadikan Lost Sales sebelum faktur terkait dihapus.", "Untuk keluhan yang sama, WO baru membawa diagnosa dan estimasi sebelumnya. Untuk keluhan berbeda, masukkan keluhan baru.", "Kunjungan awal tetap tercatat sebagai Lost Sales."] },
    ],
  },
  {
    id: "faktur-penjualan",
    category: "Penjualan",
    title: "Membuat dan Mengoreksi Faktur Penjualan",
    summary: "Faktur mengunci hasil akhir servis dan mengurangi stok barang pada cabang transaksi.",
    keywords: ["faktur", "invoice", "penjualan", "stok", "hapus"],
    route: "/invoices",
    sources: [
      { label: "Accurate: Cara menghapus Faktur Penjualan", url: "https://help.accurate.id/product/accurate-online/fitur-aol/penjualan/faktur-penjualan/cara-menghapus-faktur-penjualan/" },
    ],
    updatedAt: "24 Agustus 2026",
    sections: [
      { title: "Cara membuat", steps: ["Buka WO berstatus Selesai.", "Periksa pelanggan, kendaraan, tanggal, layanan, barang, harga, dan diskon.", "Untuk setiap barang Persediaan, pilih Gudang Pengeluaran Stok dan perhatikan saldo setelah faktur.", "Jika muncul AKAN NEGATIF, faktur tetap dapat dibuat setelah memastikan gudang yang dipilih benar.", "Simpan faktur.", "Catat pembayaran sekarang atau biarkan sebagai piutang."] },
      { title: "Nomor faktur dan nota fisik", rules: ["Nomor faktur sistem dibuat otomatis dan tidak dapat diganti agar jejak audit tetap berurutan.", "No. Nota Fisik boleh dikosongkan atau diisi sesuai nomor pada nota fisik asli.", "No. Nota Fisik yang diisi wajib unik untuk seluruh faktur; nomor yang sudah dipakai akan ditolak.", "No. Nota Fisik dapat dicari, ditampilkan pada rincian, dan ikut tercantum saat faktur dibagikan."] },
      { title: "Dampak", paragraphs: ["Saat faktur dibuat, barang persediaan mengurangi stok gudang yang dipilih. Jasa tidak memengaruhi stok.", "Stok yang kurang diperbolehkan menjadi negatif dan tetap dicatat dalam mutasi gudang. Segera cocokkan dengan penerimaan, transfer antar gudang, atau penyesuaian stok yang sah agar saldo kembali sesuai kondisi fisik."] },
      { title: "Aturan stok negatif baku", rules: ["Faktur penjualan tetap boleh disimpan ketika stok gudang nol atau kurang karena barang fisik mungkin sudah dipasang sementara penerimaannya belum dicatat.", "Sistem menampilkan saldo saat ini dan perkiraan saldo setelah faktur sebagai peringatan, bukan sebagai pemblokir transaksi.", "Penerimaan yang terlambat harus dicatat ke barang dan gudang yang sama dengan tanggal dokumen sebenarnya agar saldo dan kartu stok kembali benar.", "Stok minus wajib muncul pada laporan Stok Kosong/Minus dan segera ditindaklanjuti; jangan membuat penyesuaian fiktif hanya untuk menghilangkan angka minus.", "Transfer gudang, pembatalan dokumen, dan penyesuaian persediaan tetap memakai kontrol saldo serta otorisasi karena merupakan transaksi pengendalian stok."] },
      { title: "Aturan koreksi baku Accurate", rules: ["Faktur yang sudah memiliki pembayaran atau retur tidak dapat dihapus; hapus transaksi turunannya terlebih dahulu.", "Setelah faktur dihapus, faktur hilang dari daftar dan mutasi aktif barang, stok dikembalikan, serta relasi faktur dari WO dilepas.", "Snapshot faktur, pengguna, waktu, dan alasan penghapusan tetap tersimpan di Log Aktivitas administrator.", "WO tetap tersimpan sebagai histori pekerjaan Selesai."] },
    ],
  },
  {
    id: "pembayaran-pelanggan",
    category: "Penjualan",
    title: "Mencatat Pembayaran Pelanggan",
    summary: "Pembayaran mengurangi piutang dan masuk ke akun kas atau bank cabang.",
    keywords: ["pembayaran", "piutang", "kas", "bank", "lunas"],
    route: "/customer-payments",
    sources: [
      { label: "Accurate: Menghapus Penerimaan Penjualan", url: "https://help.accurate.id/product/accurate-online/fitur-aol/penjualan/penerimaan-penjualan/menghapus-penerimaan-penjualan/" },
    ],
    updatedAt: "20 Agustus 2026",
    sections: [
      { title: "Cara pakai", steps: ["Buka Pembayaran Pelanggan dan pilih faktur.", "Isi tanggal, nilai pembayaran, metode, dan akun kas/bank.", "Simpan pembayaran dan periksa sisa tagihan."] },
      { title: "Aturan", rules: ["Nilai pembayaran tidak boleh melebihi sisa tagihan.", "Menghapus pembayaran membuat faktur kembali terutang.", "Pembayaran yang sudah masuk setoran cabang harus dilepas dari setoran terlebih dahulu."] },
    ],
  },
  {
    id: "alur-pembelian",
    category: "Pembelian",
    title: "Alur Penerimaan, Faktur, dan Pembayaran Pembelian",
    summary: "Urutan dokumen pembelian memastikan stok dan utang supplier tercatat dengan benar.",
    keywords: ["supplier", "penerimaan", "faktur pembelian", "utang", "bayar"],
    route: "/receipts",
    sources: [
      { label: "Accurate: Faktur Pembelian dari Penerimaan Barang", url: "https://help.accurate.id/product/accurate-online/fitur-aol/pembelian/faktur-pembelian/membuat-faktur-pembelian-berasal-dari-penerimaan-barang/" },
    ],
    updatedAt: "22 Agustus 2026",
    sections: [
      { title: "Alur kerja", steps: ["Buat Penerimaan Barang ketika barang tiba di gudang.", "Jika barang belum ada, pilih Barang belum ada lalu isi Nama Barang, Kode Barcode/Kode Barang Asli bila tersedia, Kategori, Merek Barang, dan Satuan resmi.", "Pada Info lainnya, tambahkan minimal satu kecocokan kendaraan melalui Merek, Tipe/Model, Generasi, pilihan CC, dan Jenis Mesin. Pilih Universal bila barang berlaku untuk semua mobil.", "Setelah memilih barang, lengkapi modal Rincian Barang: kuantitas, satuan, harga, diskon, kategori/merek, ringkasan kecocokan, dan petugas/teknisi. Tombol Lanjut baru memasukkan barang ke tabel.", "Gunakan Info lainnya untuk mengatur kecocokan kendaraan serta Keterangan; gunakan Penangguhan untuk rincian yang memerlukan tindak lanjut.", "Periksa gudang dan jumlah fisik, lalu terima barang agar stok bertambah.", "Buat Faktur Pembelian dari penerimaan terkait; harga dan diskon penerimaan menjadi nilai awal faktur.", "Catat pembayaran supplier sebagian atau lunas."] },
      { title: "Tanda terima digital", steps: ["Buka dokumen Penerimaan Barang yang sudah berstatus Diterima, Sebagian, atau Difakturkan.", "Buka menu Dokumen lalu pilih Simpan Gambar untuk mengunduh tanda terima PNG.", "Pilih Bagikan Gambar pada HP untuk membuka menu Share perangkat dan mengirim gambar melalui WhatsApp atau aplikasi lain.", "Pilih Print Bluetooth 80 mm untuk membuka dialog cetak; pasangkan printer Bluetooth melalui pengaturan HP atau layanan printer terlebih dahulu."], rules: ["Dokumen Draft dan Batal tidak dapat diterbitkan sebagai tanda terima resmi.", "Tanda terima berisi nomor dokumen, tanggal, gudang, sumber/supplier, penerima, barang, jumlah, keterangan, dan ruang tanda tangan.", "Print Bluetooth memakai dialog cetak perangkat agar kompatibel dengan printer thermal yang tersedia; aplikasi tidak menyimpan atau mengakses PIN Bluetooth."] },
      { title: "Aturan kecocokan kendaraan", rules: ["Urutan baku adalah Merek, Tipe/Model, Generasi, CC, lalu Jenis Mesin.", "Semua Tipe, Semua Generasi, Semua CC, dan Semua Mesin berarti barang berlaku untuk seluruh pilihan di bawah tingkat tersebut.", "Satu barang boleh mempunyai beberapa kecocokan. Contoh: TOYOTA — AVANZA — ALL NEW — Semua CC — Bensin.", "CC harus berasal dari Master Kendaraan; jangan mengetik variasi CC secara bebas di transaksi.", "Pilihan jenis mesin yang baku adalah Bensin, Diesel, Hybrid, dan Listrik."] },
      { title: "Aturan", rules: ["Barang baru dari penerimaan disimpan sebagai Menunggu Verifikasi; gunakan Universal / Semua Mobil hanya bila barang memang tidak khusus kendaraan tertentu.", "Satuan menggunakan pilihan baku PCS, SET, CAN, BOTOL, LITER, JASA, UNIT, atau PAKET.", "Barcode bersifat opsional dan tidak menggantikan kode barang otomatis.", "Jika nama barang sudah ada, pilih barang lama agar master dan stok tidak terduplikasi.", "Penerimaan yang sudah difakturkan tidak dapat diedit atau dihapus.", "Untuk koreksi, hapus pembayaran supplier, lalu faktur pembelian, kemudian penerimaan barang.", "Menghapus penerimaan yang belum difakturkan mengoreksi stok otomatis."] },
    ],
  },
  {
    id: "siklus-stok-end-to-end",
    category: "Persediaan",
    title: "Siklus Stok Barang dari Masuk sampai Keluar",
    summary: "Pedoman utama seluruh mutasi stok DRAC dari saldo awal, pembelian, transfer, penjualan, hingga stok opname.",
    keywords: ["alur stok", "siklus", "masuk", "keluar", "mutasi", "saldo", "accurate"],
    route: "/warehouses",
    sources: [
      { label: "Accurate: Kumpulan panduan Persediaan", url: "https://help.accurate.id/product/persediaan/" },
      { label: "Accurate: Pemindahan Barang antar Gudang", url: "https://help.accurate.id/product/accurate-online/fitur-aol/persediaan/pemindahan-barang/mencatat-pemindahan-barang-antar-gudang/" },
      { label: "Accurate: Perintah dan Hasil Stok Opname", url: "https://help.accurate.id/product/accurate-online/fitur-aol/persediaan/perintah-stok-opname/mengenal-fitur-perintah-stok-opname/" },
    ],
    updatedAt: "20 Agustus 2026",
    sections: [
      { title: "Peta alur", steps: ["Saldo awal atau Penyesuaian Stok membentuk posisi awal barang per gudang.", "Penerimaan Barang menambah stok gudang penerima.", "Transfer Kirim mengurangi stok gudang asal; Transfer Terima menambah stok gudang tujuan.", "Faktur Penjualan final mengurangi stok dari gudang penjualan yang dipilih.", "Retur atau penyesuaian yang sah menambah/mengurangi stok sesuai kejadian sebenarnya.", "Stok Opname membandingkan saldo sistem dengan fisik; selisih yang disetujui Supervisor menghasilkan Penyesuaian Stok."] },
      { title: "Dokumen yang mengubah stok", rules: ["Tambah stok: penerimaan barang, transfer diterima, penyesuaian positif, dan retur penjualan ketika modul retur tersedia.", "Kurangi stok: faktur penjualan, transfer dikirim, penyesuaian negatif, dan retur pembelian ketika modul retur tersedia.", "Tidak mengubah stok: WO/Register, estimasi layanan, pembayaran pelanggan, pembayaran supplier, dan lembar hitung yang belum diposting."] },
      { title: "Kontrol wajib", rules: ["Setiap mutasi harus mempunyai nomor urut, tanggal efektif, waktu pencatatan, barang, gudang, kuantitas, jenis transaksi, nomor dokumen, dan pembuat.", "Stok dilihat per gudang; angka Semua Cabang merupakan hasil agregasi, bukan gudang tersendiri.", "Saldo real-time disimpan per barang dan gudang, sedangkan Mutasi aktif dapat direkonsiliasi terhadap saldo.", "Edit tanggal, keterangan, petugas, cara pengiriman, atau header lain tidak mengubah kuantitas stok dan tidak membuat mutasi baru; perubahan tanggal hanya memperbarui tanggal efektif pada mutasi aktif yang sama.", "Jika faktur penjualan atau penerimaan yang belum memiliki transaksi turunan dihapus, dokumen dan mutasinya tidak lagi tampil; stok dikembalikan dan snapshot penghapusan disimpan di Log Aktivitas.", "Transfer dan Penyesuaian Posted tetap memakai Batalkan serta mutasi pembalik karena merupakan dokumen kontrol gudang.", "Gudang yang masih mempunyai saldo atau dokumen terbuka tidak dapat dinonaktifkan.", "Koreksi dimulai dari dokumen paling akhir agar hubungan sumber dan turunan tetap konsisten.", "Sesudah koreksi, cocokkan Stok per Gudang, Kartu Stok/Mutasi, serta laporan terkait."] },
      { title: "Perbedaan penerapan DRAC", paragraphs: ["Accurate dapat memisahkan Pengiriman Pesanan dan Faktur Penjualan. Pada alur servis DRAC saat ini, stok barang jasa servis berkurang ketika Faktur Penjualan final dibuat. Perbedaan ini harus tetap disebutkan dalam dokumentasi agar pengguna tidak mengira WO sudah memotong stok."] },
    ],
  },
  {
    id: "barang-jasa-dan-stok",
    category: "Persediaan",
    title: "Barang, Jasa, dan Perhitungan Stok",
    summary: "Bedakan barang persediaan dan jasa agar laporan stok tidak tercampur.",
    keywords: ["barang", "jasa", "stok", "kategori", "merek", "satuan"],
    route: "/items",
    updatedAt: "20 Agustus 2026",
    sections: [
      { title: "Cara pakai", steps: ["Buat kategori, merek, dan satuan yang diperlukan.", "Pilih tipe Persediaan untuk barang yang jumlahnya dilacak.", "Pilih tipe Jasa untuk pekerjaan yang tidak mempunyai kuantitas stok.", "Gunakan filter stok = 0, stok > 0, atau stok < 0 saat memeriksa data."] },
      { title: "Aturan", rules: ["Stok per barang dihitung dari seluruh mutasi pada gudang/cabang yang dipilih.", "Jasa ditampilkan dengan stok kosong dan tidak masuk lembar penghitungan stok.", "Master yang sudah digunakan transaksi sebaiknya dinonaktifkan, bukan dihapus."] },
    ],
  },
  {
    id: "transfer-gudang",
    category: "Persediaan",
    title: "Transfer Barang antar Gudang",
    summary: "Kirim dari gudang asal lalu terima di gudang tujuan agar stok perjalanan dapat dilacak.",
    keywords: ["transfer", "gudang", "kirim", "terima", "stok perjalanan"],
    route: "/warehouse-transfers",
    sources: [
      { label: "Accurate: Pemindahan Barang antar Gudang", url: "https://help.accurate.id/product/accurate-online/fitur-aol/persediaan/pemindahan-barang/mencatat-pemindahan-barang-antar-gudang/" },
      { label: "Accurate: Barang hilang saat pengiriman", url: "https://help.accurate.id/product/accurate-online/fitur-aol/persediaan/stok-hilang-pengiriman/" },
    ],
    updatedAt: "20 Agustus 2026",
    sections: [
      { title: "Alur kerja", steps: ["Pilih gudang asal dan gudang tujuan.", "Tambahkan barang dan simpan sebagai Draft jika belum final.", "Kirim transfer; stok gudang asal berkurang dan barang berstatus Dalam Perjalanan.", "Saat barang tiba, catat penerimaan sebagian atau seluruhnya; stok gudang tujuan bertambah.", "Jika transfer yang sudah dikirim harus dibatalkan, isi alasan dan gunakan Batalkan agar sistem membuat mutasi pembalik."] },
      { title: "Aturan", rules: ["Gudang asal dan tujuan harus berbeda.", "Jumlah kirim harus tersedia pada gudang asal.", "Jumlah terima tidak boleh melebihi sisa kiriman.", "Transfer selesai setelah seluruh jumlah diterima.", "Hanya Draft yang dapat dihapus langsung.", "Pembatalan ditolak jika barang yang sudah diterima tidak lagi cukup untuk dikembalikan.", "Barang hilang atau rusak di perjalanan dicatat melalui penyesuaian yang merujuk transfer; penerimaan tetap memakai jumlah fisik yang benar-benar tiba."] },
    ],
  },
  {
    id: "penyesuaian-stok",
    category: "Persediaan",
    title: "Penyesuaian Persediaan dan HPP",
    summary: "Gunakan penyesuaian untuk saldo awal atau koreksi selisih yang dapat dipertanggungjawabkan.",
    keywords: ["adjustment", "penyesuaian", "saldo awal", "import", "hapus", "posted", "hpp", "nilai persediaan"],
    route: "/opening-stock",
    sources: [
      { label: "Accurate: Penyesuaian Persediaan", url: "https://help.accurate.id/product/penyesuaian-persediaan/" },
      { label: "Accurate: Penyesuaian Nilai dengan Stok Tetap", url: "https://help.accurate.id/product/accurate-online/fitur-aol/persediaan/penyesuaian-persediaan/mencatat-penyesuaian-nilai-persediaan-tanpa-merubah-stok-barang/" },
      { label: "Accurate: Penghapusan Penyesuaian dari Saldo Awal", url: "https://help.accurate.id/product/accurate-online/fitur-aol/persediaan/error-hapus-saldo-awal/" },
    ],
    updatedAt: "16 November 2026",
    sections: [
      { title: "Cara pakai", steps: ["Buat atau impor rincian barang, gudang, dan kuantitas.", "Simpan sebagai Draft dan periksa baris yang tidak valid.", "Posting dokumen setelah seluruh nilai benar.", "Periksa hasilnya pada stok per gudang dan mutasi barang."] },
      { title: "Aturan koreksi seperti Accurate", steps: ["Administrator atau Owner memilih Penyesuaian HPP pada daftar, atau memilih jenis Penyesuaian HPP — Stok Tetap pada Data Baru.", "Pilih barang dan gudang. Sistem mengambil jumlah stok dan HPP lama; masukkan HPP baru lalu periksa selisih nilai.", "Pada Info lainnya pilih Akun Penyesuaian dan isi Alasan Koreksi. Simpan Draft untuk diperiksa, atau Simpan untuk posting."], rules: ["Jumlah stok gudang dan cabang tetap. Sistem mencatat pasangan keluar/masuk dengan kuantitas sama dan menjurnal selisih nilai ke akun persediaan serta akun penyesuaian.", "HPP mengikuti sumber nilai yang digunakan aplikasi untuk transaksi berikutnya. Koreksi ini tidak menghitung ulang jurnal penjualan atau pemakaian yang sudah terposting, dan tidak mengubah metode penilaian menjadi FIFO/rata-rata.", "Stok harus lebih dari nol. Tanggal mendatang atau tanggal sebelum mutasi berikutnya ditolak; stok dan HPP diperiksa kembali saat posting.", "Draft dapat diubah atau dihapus. Penyesuaian HPP terposting dipertahankan untuk audit; pembatalan dengan alasan hanya tersedia selama belum ada mutasi lanjutan barang di gudang terkait."] },
    ],
  },
  {
    id: "stok-opname",
    category: "Persediaan",
    title: "Lembar Penghitungan Stok (Stok Opname)",
    summary: "Hitung fisik stok per gudang setiap akhir bulan; selisihnya otomatis menjadi Penyesuaian Stok dan jurnal.",
    keywords: ["stok opname", "hitung", "fisik", "gudang", "kategori", "selisih", "penyesuaian", "bulanan", "pdf"],
    route: "/reports/stock-count-sheet",
    sources: [
      { label: "Accurate: Perintah dan Hasil Stok Opname", url: "https://help.accurate.id/product/accurate-online/fitur-aol/persediaan/perintah-stok-opname/mengenal-fitur-perintah-stok-opname/" },
      { label: "Accurate: Urutan menghapus Stok Opname", url: "https://help.accurate.id/product/accurate-online/fitur-aol/persediaan/perintah-stok-opname/hapus-perintah-stok/" },
    ],
    updatedAt: "11 Desember 2026",
    sections: [
      { title: "Cara pakai setiap bulan", steps: ["Klik + pada daftar Stok Opname. Isi Tanggal Opname dengan tanggal terakhir bulan itu, lalu pilih Gudang.", "Tambahkan barang lewat kolom pencarian, atau klik Ambil untuk mengambil Per Kategori, Semua Barang, atau Impor dari Excel. Cetak lembar bila perlu.", "Isi Hitung Fisik setiap barang. Kosong berarti belum diperiksa; 0 berarti barang habis.", "Bila penghitungan belum selesai, klik panah di samping Simpan lalu pilih Simpan Draf. Stok belum berubah.", "Klik Simpan. Untuk barang yang berselisih, sistem membuat Penyesuaian Stok dan jurnal otomatis, lalu mengubah stok gudang."] },
      { title: "Tanggal opname", rules: ["Stok Sistem dihitung sampai akhir hari pada Tanggal Opname (pukul 23.59), termasuk semua transaksi pada tanggal itu.", "Lakukan hitung fisik setelah transaksi hari itu selesai, atau pagi hari berikutnya sebelum ada transaksi baru.", "Bila ada transaksi barang yang sudah dihitung sebelum Anda klik Simpan, penyimpanan ditolak. Klik Muat ulang stok acuan, periksa Hitung Fisik, lalu simpan lagi.", "Tanggal opname tidak boleh melewati hari ini."] },
      { title: "Selisih, koreksi, dan hapus", rules: ["Selisih = Hitung Fisik − Stok Sistem. Hanya barang yang berselisih yang masuk Penyesuaian Stok.", "Jurnal selisih: stok bertambah mendebit Persediaan; stok berkurang mendebit Beban Selisih Stok. Nilainya memakai HPP pada Tanggal Opname. Akun diatur di Pengaturan > Akun Default.", "Penyesuaian Stok dari opname tidak dapat diubah atau dihapus dari menu Penyesuaian Stok. Ubah atau hapus melalui opname asalnya.", "Mengubah opname yang sudah disimpan memperbarui Penyesuaian Stok dan jurnalnya dengan nomor yang sama.", "Menghapus opname juga menghapus Penyesuaian Stok dan jurnalnya, lalu mengembalikan stok seperti sebelum opname.", "Barang yang sudah dihitung pada opname bertanggal lebih baru tidak dapat diubah oleh opname bertanggal lebih awal. Koreksi opname terbaru terlebih dahulu."] },
      { title: "Dokumen Lama", rules: ["Perintah dan Hasil Stok Opname dua tahap yang dibuat sebelumnya dibuka melalui tombol Dokumen Lama di daftar Stok Opname."] },
    ],
  },
  {
    id: "aturan-hapus-transaksi",
    category: "Administrasi",
    title: "Aturan Edit, Hapus, dan Urutan Dokumen",
    summary: "DRAC mengikuti pola Accurate: koreksi dilakukan dari dokumen paling akhir.",
    keywords: ["hapus", "edit", "koreksi", "urutan", "accurate", "dokumen turunan"],
    sources: [
      { label: "Accurate: Menghapus Faktur Penjualan", url: "https://help.accurate.id/product/accurate-online/fitur-aol/penjualan/faktur-penjualan/cara-menghapus-faktur-penjualan/" },
      { label: "Accurate: Menghapus Penerimaan Penjualan", url: "https://help.accurate.id/product/accurate-online/fitur-aol/penjualan/penerimaan-penjualan/menghapus-penerimaan-penjualan/" },
      { label: "Accurate: Urutan menghapus Stok Opname", url: "https://help.accurate.id/product/accurate-online/fitur-aol/persediaan/perintah-stok-opname/hapus-perintah-stok/" },
    ],
    updatedAt: "20 Agustus 2026",
    sections: [
      { title: "Prinsip", paragraphs: ["Faktur Penjualan dan Penerimaan Barang dapat dihapus setelah pembayaran, retur, atau faktur turunannya dilepas; dokumen serta mutasi aktifnya hilang, stok kembali, dan snapshot tetap tercatat di Log Aktivitas. Penyesuaian Persediaan memakai aksi Hapus langsung: dokumen dan mutasinya dihapus, saldo stok dikoreksi otomatis tanpa membuat mutasi pembalik. Untuk dokumen lama berstatus Dibatalkan, penghapusan tidak mengoreksi stok lagi. Sistem memeriksa kecocokan mutasi dan ketersediaan stok sebelum menghapus. Riwayat penghapusan tetap tersimpan untuk audit. Penyesuaian yang terkait Hasil Stok Opname tidak dapat dihapus. Transfer Gudang tetap mengikuti alur pembatalannya."] },
      { title: "Urutan koreksi", steps: ["Hapus pembayaran terlebih dahulu.", "Hapus faktur penjualan atau pembelian.", "Hapus dokumen sumber seperti penerimaan bila masih perlu.", "Periksa kembali stok, piutang/utang, dan laporan setelah koreksi."] },
      { title: "Aturan", rules: ["Sistem menolak penghapusan dokumen yang masih memiliki transaksi turunan.", "Retur digunakan bila benar-benar terjadi pengembalian barang, bukan untuk menutupi salah input.", "Master yang memiliki histori tidak dihapus; nonaktifkan agar referensi transaksi tetap utuh."] },
    ],
  },
  {
    id: "kas-bank-dan-setoran",
    category: "Kas & Bank",
    title: "Kas, Bank, dan Setoran Cabang",
    summary: "Pisahkan uang yang masih berada di cabang dari uang yang sudah disetor.",
    keywords: ["kas", "bank", "setoran", "cabang", "verifikasi"],
    route: "/branch-deposits",
    updatedAt: "20 Agustus 2026",
    sections: [
      { title: "Alur kerja", steps: ["Pembayaran pelanggan masuk ke akun kas/bank yang dipilih.", "Kumpulkan pembayaran tunai yang akan disetor.", "Buat Setoran Cabang dan pilih transaksi sumber.", "Verifikasikan setoran sesuai bukti penerimaan bank/pusat."] },
      { title: "Aturan", rules: ["Pembayaran yang telah masuk setoran tidak dapat diedit atau dihapus sebelum setoran dibatalkan.", "Nilai setoran harus dapat ditelusuri ke transaksi pembayaran sumber."] },
    ],
  },
  {
    id: "laporan-dan-ekspor",
    category: "Laporan",
    title: "Memfilter, Mencetak, dan Mengekspor Laporan",
    summary: "Gunakan parameter laporan untuk memperoleh hasil yang konsisten dan dapat diaudit.",
    keywords: ["laporan", "filter", "pdf", "print", "excel", "kategori"],
    route: "/reports",
    updatedAt: "20 Agustus 2026",
    sections: [
      { title: "Cara pakai", steps: ["Pilih jenis laporan dari Daftar Laporan.", "Tentukan periode, cabang, gudang, dan filter tambahan.", "Klik Tampilkan dan periksa jumlah data.", "Gunakan Cetak untuk PDF atau Ekspor untuk Excel."] },
      { title: "Aturan", rules: ["Judul laporan harus menampilkan parameter utama yang digunakan.", "Semua Cabang berarti gabungan cabang yang dapat diakses pengguna.", "Gunakan pengelompokan kategori ketika diperlukan untuk pemeriksaan fisik atau rekap."] },
    ],
  },
  {
    id: "pengguna-role-dan-owner",
    category: "Administrasi",
    title: "Pengguna, Role, dan Akun Owner",
    summary: "Atur akses berdasarkan tugas pengguna dan prinsip hak minimum.",
    keywords: ["pengguna", "role", "owner", "permission", "hak akses"],
    route: "/users",
    updatedAt: "20 Agustus 2026",
    sections: [
      { title: "Cara pakai", steps: ["Buat role sesuai fungsi kerja.", "Aktifkan hanya izin yang diperlukan.", "Buat pengguna lalu tentukan role dan cabang yang boleh diakses.", "Uji login pengguna sebelum dipakai operasional."] },
      { title: "Aturan", rules: ["Owner memiliki akses penuh dan akunnya tidak dapat dihapus.", "Perubahan tanggal mundur, penghapusan, dan maintenance hanya diberikan kepada pengguna berwenang.", "Nonaktifkan akun yang tidak lagi digunakan."] },
    ],
  },
  {
    id: "asisten-ai",
    category: "Administrasi",
    title: "Menggunakan Asisten AI dengan Aman",
    summary: "Asisten membantu pencarian dan input, tetapi konfirmasi pengguna tetap menjadi kontrol akhir.",
    keywords: ["ai", "reg", "cek", "list", "konfirmasi"],
    route: "/ai",
    updatedAt: "20 Agustus 2026",
    sections: [
      { title: "Perintah utama", steps: ["Gunakan reg untuk memulai registrasi WO.", "Gunakan cek untuk mencari pelanggan, kendaraan, atau histori.", "Gunakan list untuk menampilkan daftar master."] },
      { title: "Aturan", rules: ["Periksa kembali nama, telepon, kendaraan, cabang, dan keluhan sebelum konfirmasi.", "Pelanggan yang mirip harus dipilih secara eksplisit; sistem tidak boleh mengganti identitas diam-diam.", "Asisten mengikuti hak akses pengguna yang sedang login."] },
    ],
  },
];
