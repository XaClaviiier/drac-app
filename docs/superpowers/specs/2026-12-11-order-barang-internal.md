# Order Barang Internal — Spec

Tanggal: 2026-12-11. Sumber: percakapan dengan pemilik (axlfong), keputusan yang disetujui.

## Masalah
"Purchase Order" yang dibuat dari Stok Kurang tidak punya supplier dan harga; isinya permintaan barang internal cabang. Status "Diterima" diklik manual dan tidak terhubung ke Terima Barang, sehingga stok masuk dan order bisa tidak cocok.

## Keputusan
1. Nama tampilan **Order Barang** (menggantikan "Purchase Order"). Nomor baru `OB-<KODECABANG>-YYYYMM-0001`; nomor lama `PR-`/`PO-` tetap.
2. Order Barang adalah modul dokumen seperti modul lain (Terima Barang): daftar + tab + editor dengan rail tombol standar di samping (Simpan dengan pilihan Simpan Draf, Cetak, Lainnya, Hapus).
3. **+ Baru** membuka editor yang menampilkan barang kurang seperti laporan Stok Kurang (kolom Stok, Min, Target, Terpakai/minggu, Terjual, Sudah Dipesan, Jumlah Pesan); jumlah diketik, tanpa centang. Ada pilihan menampilkan semua barang agar barang yang belum kurang juga bisa dipesan.
4. Laporan **Stok Kurang / Perlu Dipesan** tetap berdiri sendiri dan tetap bisa langsung membuat Order Barang dari footer.
5. Order Barang **tidak bisa menjadi PO** (tidak ada supplier, harga, atau status "Dipesan ke supplier").
6. Dari Order Barang bisa **Terima Barang**: form penerimaan terisi barang dan **sisa** jumlah order; penerimaan menyimpan tautan ke order dan baris order.
7. **Terima sebagian boleh.** Status order otomatis dari penerimaan: Diajukan → Diterima Sebagian → Diterima. Tidak ada tombol "Tandai Diterima" manual.
8. Kolom "Sudah Dipesan" di Stok Kurang = sisa order terbuka (diminta − diterima), sehingga barang yang sudah datang tidak dihitung lagi.
9. Satu Order Barang untuk satu cabang; editor dan pembuatan hanya saat satu cabang dipilih (bukan Semua Cabang).
10. Diminta Oleh tetap ada (bawaan user login, divalidasi server per cabang). Tanpa harga, tanpa supplier.
