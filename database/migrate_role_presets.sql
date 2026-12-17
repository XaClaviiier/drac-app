-- Isi hak akses role bawaan Kasir (KSR) dan Supervisor (SPV) dengan template di src/lib/roleMatrix.ts.
-- Hanya menyentuh role yang izinnya masih persis seed lama (dashboard:view, ai:view);
-- role yang sudah diubah pengguna tidak ditimpa. ADM (dihitung server) dan TKN (dipaksa server)
-- sengaja tidak disentuh. Aman dijalankan berulang.
UPDATE `roles`
SET `permissions` = JSON_ARRAY('dashboard:view', 'ai:view', 'wo:view', 'invoice:view', 'invoice:create', 'invoice:edit', 'payment:view', 'payment:create', 'customer:view', 'customer:create', 'customer:edit', 'vehicle:view', 'vehicle:create', 'vehicle:edit', 'item:view', 'cash:deposit')
WHERE `code` = 'KSR'
  AND JSON_CONTAINS(`permissions`, JSON_ARRAY('dashboard:view', 'ai:view')) = 1
  AND JSON_LENGTH(`permissions`) = 2;

UPDATE `roles`
SET `permissions` = JSON_ARRAY('dashboard:view', 'ai:view', 'wo:view', 'wo:create', 'wo:edit', 'invoice:view', 'invoice:create', 'invoice:edit', 'payment:view', 'payment:create', 'payment:edit', 'cash:deposit', 'customer:view', 'customer:create', 'customer:edit', 'vehicle:view', 'vehicle:create', 'vehicle:edit', 'item:view', 'item:create', 'item:edit', 'receipt:view', 'receipt:create', 'receipt:edit', 'request:view', 'request:create', 'request:edit', 'purchase:view', 'purchase:create', 'item_usage:view', 'item_usage:create', 'item_usage:edit', 'stock_opname:view', 'stock_opname:create', 'stock_opname:count', 'report:workorders', 'report:sales', 'report:inventory', 'report:stock_card', 'report:stock_movements', 'purchase:edit', 'request:order', 'item_usage:post', 'item_usage:cancel', 'stock_opname:post', 'report:purchases', 'report:stock_opname', 'report:performance')
WHERE `code` = 'SPV'
  AND JSON_CONTAINS(`permissions`, JSON_ARRAY('dashboard:view', 'ai:view')) = 1
  AND JSON_LENGTH(`permissions`) = 2;
