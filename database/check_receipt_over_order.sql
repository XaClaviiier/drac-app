-- READ-ONLY. Hanya SELECT; aman dijalankan di produksi (phpMyAdmin/DirectAdmin).
-- Cek penerimaan Terima Barang yang melebihi sisa Order Barang (aturan baru PR #129).
-- Penerimaan yang dihitung = status BUKAN 'Draft' dan BUKAN 'Batal'.

-- 1) Baris order yang total penerimaannya melebihi qty dipesan.
SELECT pr.request_number,
       pr.status            AS status_order,
       pri.id               AS baris_order,
       i.code               AS kode_barang,
       i.name               AS nama_barang,
       pri.requested_qty    AS qty_dipesan,
       SUM(gri.qty)         AS qty_diterima,
       SUM(gri.qty) - pri.requested_qty AS kelebihan,
       COUNT(DISTINCT gr.id) AS jumlah_penerimaan
FROM purchase_request_items pri
JOIN purchase_requests pr      ON pr.id = pri.request_id
JOIN goods_receipt_items gri   ON gri.request_item_id = pri.id
JOIN goods_receipts gr         ON gr.id = gri.receipt_id AND gr.request_id = pri.request_id
LEFT JOIN items i              ON i.id = pri.item_id
WHERE gr.status NOT IN ('Draft', 'Batal')
GROUP BY pr.request_number, pr.status, pri.id, i.code, i.name, pri.requested_qty
HAVING SUM(gri.qty) > pri.requested_qty
ORDER BY kelebihan DESC, pr.request_number;

-- 2) Rincian penerimaan untuk baris yang melebihi (jalankan setelah query 1).
SELECT pr.request_number,
       pri.id            AS baris_order,
       pri.requested_qty AS qty_dipesan,
       gr.receipt_number,
       gr.date           AS tanggal,
       gr.status         AS status_penerimaan,
       gr.branch_id,
       gri.qty           AS qty_penerimaan
FROM purchase_request_items pri
JOIN purchase_requests pr    ON pr.id = pri.request_id
JOIN goods_receipt_items gri ON gri.request_item_id = pri.id
JOIN goods_receipts gr       ON gr.id = gri.receipt_id AND gr.request_id = pri.request_id
WHERE gr.status NOT IN ('Draft', 'Batal')
  AND pri.id IN (
      SELECT x.id FROM (
          SELECT pri2.id
          FROM purchase_request_items pri2
          JOIN goods_receipt_items g2 ON g2.request_item_id = pri2.id
          JOIN goods_receipts r2      ON r2.id = g2.receipt_id AND r2.request_id = pri2.request_id
          WHERE r2.status NOT IN ('Draft', 'Batal')
          GROUP BY pri2.id, pri2.requested_qty
          HAVING SUM(g2.qty) > pri2.requested_qty
      ) x
  )
ORDER BY pr.request_number, pri.id, gr.date, gr.receipt_number;

-- 3) Baris penerimaan yang menunjuk baris order milik order lain (data tidak konsisten).
SELECT gr.receipt_number, gr.request_id AS order_penerimaan,
       gri.request_item_id, pri.request_id AS order_baris, gri.qty
FROM goods_receipt_items gri
JOIN goods_receipts gr ON gr.id = gri.receipt_id
LEFT JOIN purchase_request_items pri ON pri.id = gri.request_item_id
WHERE gri.request_item_id IS NOT NULL
  AND (pri.id IS NULL OR pri.request_id <> gr.request_id);

-- Catatan: bila muncul error "Illegal mix of collations", tambahkan COLLATE pada kolom join
-- (mis. gri.request_item_id COLLATE utf8mb4_unicode_ci = pri.id) atau kabari saya.
-- Query 1 kosong = aman untuk di-deploy; ada baris = penerimaan itu akan ditolak saat diedit/diterima.
