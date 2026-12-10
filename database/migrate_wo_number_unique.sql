-- Pastikan nomor WO dan nomor faktur unik di database produksi.
-- Skema dasar (dokterac_schema.sql) sudah punya UNIQUE KEY, tetapi folder api/
-- tidak membuatnya, jadi database lama bisa saja tidak memilikinya.
-- JANGAN langsung dijalankan penuh. Urutan aman:
--   1. Jalankan langkah 1 dan 2 (hanya membaca). Hasil langkah 2 harus kosong.
--   2. Jika langkah 2 menampilkan baris, bereskan nomor kembar itu secara manual
--      (jangan hapus dokumen; ubah nomor salah satunya dengan persetujuan pemilik).
--   3. Baru jalankan langkah 3 untuk tabel yang indeksnya belum ada.

-- Langkah 1: indeks unik yang sudah ada.
SHOW INDEX FROM work_orders WHERE Column_name = 'wo_number';
SHOW INDEX FROM sales_invoices WHERE Column_name = 'invoice_number';

-- Langkah 2: nomor kembar (harus 0 baris).
SELECT wo_number, COUNT(*) AS jumlah FROM work_orders GROUP BY wo_number HAVING COUNT(*) > 1;
SELECT invoice_number, COUNT(*) AS jumlah FROM sales_invoices GROUP BY invoice_number HAVING COUNT(*) > 1;

-- Langkah 3: pasang indeks hanya jika langkah 1 menunjukkan indeks belum ada
-- (kolom Non_unique = 0 berarti sudah unik).
-- ALTER TABLE work_orders ADD UNIQUE KEY uq_work_orders_wo_number (wo_number);
-- ALTER TABLE sales_invoices ADD UNIQUE KEY uq_sales_invoices_invoice_number (invoice_number);
