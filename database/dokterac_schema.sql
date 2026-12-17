-- ==========================================================
-- DOKTER AC MOBIL - Database Schema
-- Untuk MySQL/MariaDB (cPanel)
-- Version: 1.0
-- ==========================================================

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
SET time_zone = "+07:00";

-- ==========================================================
-- 1. TABEL CABANG (BRANCHES)
-- ==========================================================
CREATE TABLE IF NOT EXISTS `branches` (
  `id` VARCHAR(20) NOT NULL,
  `code` VARCHAR(20) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `company_name` VARCHAR(150) NOT NULL DEFAULT '',
  `address` TEXT,
  `phone` VARCHAR(30),
  `is_active` TINYINT(1) DEFAULT 1,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sample Data
INSERT INTO `branches` (`id`, `code`, `name`, `address`, `phone`, `is_active`) VALUES
('BR-001', 'CBG-001', 'CABANG PERINTIS', 'Jl. Perintis Kemerdekaan No. 45, Makassar', '0411-123456', 1),
('BR-002', 'CBG-002', 'CABANG CAKALANG', 'Jl. Cakalang No. 12, Makassar', '0411-234567', 1),
('BR-003', 'CBG-003', 'CABANG MAMUJU', 'Jl. Karampuang No. 8, Mamuju', '0426-345678', 1);

-- ==========================================================
-- 2. TABEL ROLES (GRUP AKSES)
-- ==========================================================
CREATE TABLE IF NOT EXISTS `roles` (
  `id` VARCHAR(20) NOT NULL,
  `code` VARCHAR(20) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `description` TEXT,
  `permissions` JSON,
  `is_active` TINYINT(1) DEFAULT 1,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `roles` (`id`, `code`, `name`, `description`, `permissions`, `is_active`) VALUES
('1', 'ADM', 'Administrator', 'Akses penuh semua fitur & cabang', JSON_ARRAY('dashboard:view', 'ai:view'), 1),
('2', 'SPV', 'Supervisor', 'Mengelola operasional & semua cabang', JSON_ARRAY('dashboard:view', 'ai:view', 'wo:view', 'wo:create', 'wo:edit', 'invoice:view', 'invoice:create', 'invoice:edit', 'payment:view', 'payment:create', 'payment:edit', 'cash:deposit', 'customer:view', 'customer:create', 'customer:edit', 'vehicle:view', 'vehicle:create', 'vehicle:edit', 'item:view', 'item:create', 'item:edit', 'receipt:view', 'receipt:create', 'receipt:edit', 'request:view', 'request:create', 'request:edit', 'purchase:view', 'purchase:create', 'item_usage:view', 'item_usage:create', 'item_usage:edit', 'stock_opname:view', 'stock_opname:create', 'stock_opname:count', 'report:workorders', 'report:sales', 'report:inventory', 'report:stock_card', 'report:stock_movements', 'purchase:edit', 'request:order', 'item_usage:post', 'item_usage:cancel', 'stock_opname:post', 'report:purchases', 'report:stock_opname', 'report:performance'), 1),
('3', 'KSR', 'Kasir', 'Melayani transaksi faktur', JSON_ARRAY('dashboard:view', 'ai:view', 'wo:view', 'invoice:view', 'invoice:create', 'invoice:edit', 'payment:view', 'payment:create', 'customer:view', 'customer:create', 'customer:edit', 'vehicle:view', 'vehicle:create', 'vehicle:edit', 'item:view', 'cash:deposit'), 1),
('4', 'TKN', 'Teknisi', 'Mengerjakan order kerja service AC', JSON_ARRAY('dashboard:view', 'ai:view', 'wo:view', 'wo:create', 'wo:edit'), 1);

-- ==========================================================
-- 3. TABEL USERS (PENGGUNA)
-- ==========================================================
CREATE TABLE IF NOT EXISTS `users` (
  `id` VARCHAR(20) NOT NULL,
  `username` VARCHAR(50) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(100),
  `password` VARCHAR(255) NOT NULL,
  `role_id` VARCHAR(20) NOT NULL,
  `branch_id` VARCHAR(20) NOT NULL,
  `is_active` TINYINT(1) DEFAULT 1,
  `last_login` TIMESTAMP NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`),
  FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`),
  FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Default users (password: admin123, kasir123, teknisi123, spv123)
-- CATATAN: Ini masih plain text, di Laravel nanti akan di-hash bcrypt
INSERT INTO `users` (`id`, `username`, `name`, `email`, `password`, `role_id`, `branch_id`, `is_active`) VALUES
('1', 'admin', 'ADMIN UTAMA', 'admin@dokterac.id', 'admin123', '1', 'BR-001', 1),
('2', 'kasir1', 'SITI KASIR', 'kasir1@dokterac.id', 'kasir123', '3', 'BR-001', 1),
('3', 'teknisi1', 'BUDI TEKNISI', 'teknisi1@dokterac.id', 'teknisi123', '4', 'BR-001', 1),
('4', 'spv1', 'AGUS SUPERVISOR', 'spv1@dokterac.id', 'spv123', '2', 'BR-002', 1),
('5', 'kasir2', 'RINA KASIR', 'kasir2@dokterac.id', 'kasir123', '3', 'BR-002', 1),
('6', 'teknisi2', 'DONI TEKNISI', 'teknisi2@dokterac.id', 'teknisi123', '4', 'BR-003', 1),
('7', 'kasir3', 'MAYA KASIR', 'kasir3@dokterac.id', 'kasir123', '3', 'BR-003', 1);

-- ==========================================================
-- 4. TABEL CUSTOMERS (PELANGGAN)
-- ==========================================================
CREATE TABLE IF NOT EXISTS `customers` (
  `id` VARCHAR(20) NOT NULL,
  `customer_code` VARCHAR(20) NOT NULL,
  `payment_term_days` SMALLINT UNSIGNED DEFAULT NULL,
  `name` VARCHAR(100) NOT NULL,
  `phone` VARCHAR(30),
  `email` VARCHAR(100),
  `address` TEXT,
  `branch_id` VARCHAR(20) NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `customer_code` (`customer_code`),
  KEY `idx_branch` (`branch_id`),
  FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 5. TABEL VEHICLES (KENDARAAN)
-- ==========================================================
CREATE TABLE IF NOT EXISTS `vehicles` (
  `id` VARCHAR(20) NOT NULL,
  `plate_number` VARCHAR(20) NOT NULL,
  `brand` VARCHAR(50),
  `model` VARCHAR(50),
  `brand_id` VARCHAR(64),
  `model_id` VARCHAR(64),
  `generation_id` VARCHAR(64),
  `generation_name` VARCHAR(100) NOT NULL DEFAULT '',
  `engine_cc` SMALLINT UNSIGNED,
  `engine_type` VARCHAR(20),
  `engine_code` VARCHAR(50),
  `variant` VARCHAR(100),
  `transmission` VARCHAR(20),
  `hvac_type` VARCHAR(30),
  `year` INT,
  `color` VARCHAR(30),
  `customer_id` VARCHAR(20),
  `customer_name` VARCHAR(100),
  `customer_code` VARCHAR(20),
  `phone` VARCHAR(30),
  `address` TEXT,
  `registration_date` DATE,
  `notes` TEXT,
  `branch_id` VARCHAR(20) NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_plate` (`plate_number`),
  KEY `idx_customer` (`customer_id`),
  KEY `idx_branch` (`branch_id`),
  FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 6. TABEL SUPPLIERS
-- ==========================================================
CREATE TABLE IF NOT EXISTS `suppliers` (
  `id` VARCHAR(20) NOT NULL,
  `code` VARCHAR(20) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `contact_person` VARCHAR(100),
  `phone` VARCHAR(30),
  `email` VARCHAR(100),
  `address` TEXT,
  `is_active` TINYINT(1) DEFAULT 1,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 7. TABEL ITEM CATEGORIES (KATEGORI BARANG)
-- ==========================================================
CREATE TABLE IF NOT EXISTS `item_categories` (
  `id` VARCHAR(20) NOT NULL,
  `code` VARCHAR(20) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `type` ENUM('Semua', 'Persediaan', 'Jasa', 'Non Persediaan', 'Group') DEFAULT 'Semua',
  `description` TEXT,
  `is_active` TINYINT(1) DEFAULT 1,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `code` (`code`),
  UNIQUE KEY `unique_category_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `item_categories` (`id`, `code`, `name`, `type`, `description`, `is_active`) VALUES
('1', 'KAT-001', 'Sparepart AC', 'Persediaan', 'Komponen utama sistem AC mobil', 1),
('2', 'KAT-002', 'Chemical & Freon', 'Persediaan', 'Freon, cleaner, coolant', 1),
('3', 'KAT-003', 'Jasa Service AC', 'Jasa', 'Jasa teknisi & perawatan AC', 1),
('4', 'KAT-004', 'Tools Bengkel', 'Non Persediaan', 'Alat bengkel operasional', 1);

-- Master jenis barang/spare part, terpisah dari sifat Persediaan/Jasa
CREATE TABLE IF NOT EXISTS `item_product_types` (
  `id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(20) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `category_id` VARCHAR(20),
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_item_product_type_code` (`code`),
  UNIQUE KEY `uq_item_product_type_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `item_product_types` (`id`, `code`, `name`, `category_id`, `is_active`) VALUES
('IPT-MOTOR-BLOWER', 'MB', 'MOTOR BLOWER', '1', 1);

-- ==========================================================
-- 8. TABEL ITEMS (BARANG & JASA)
-- ==========================================================
-- Item creation prepares fitment queries even with no explicit fitment rows.
-- Keep these catalog prerequisites available without visiting vehicle-catalog.
CREATE TABLE IF NOT EXISTS `vehicle_brands` (
  `id` VARCHAR(64) NOT NULL PRIMARY KEY,
  `name` VARCHAR(100) NOT NULL UNIQUE,
  `item_code` CHAR(2) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vehicle_models` (
  `id` VARCHAR(64) NOT NULL PRIMARY KEY,
  `brand_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_vehicle_model (brand_id, name),
  CONSTRAINT fk_vehicle_model_brand FOREIGN KEY (brand_id) REFERENCES vehicle_brands(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vehicle_generations` (
  `id` VARCHAR(64) NOT NULL PRIMARY KEY,
  `model_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `aliases` VARCHAR(500) NOT NULL DEFAULT '',
  `year_from` SMALLINT UNSIGNED NULL,
  `year_to` SMALLINT UNSIGNED NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_vehicle_generation (model_id, name),
  KEY idx_generation_model (model_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vehicle_generation_engines` (
  `generation_id` VARCHAR(64) NOT NULL,
  `engine_cc` SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (generation_id, engine_cc)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `items` (
  `id` VARCHAR(20) NOT NULL,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(200) NOT NULL,
  `category_id` VARCHAR(20),
  `category_name` VARCHAR(100),
  `product_type_id` VARCHAR(64),
  `product_type_name` VARCHAR(100),
  `type` ENUM('Persediaan', 'Jasa', 'Non Persediaan', 'Group') NOT NULL,
  `brand` VARCHAR(50),
  `item_brand_id` VARCHAR(64),
  `vehicle_brand_id` VARCHAR(64),
  `vehicle_brand_name` VARCHAR(100),
  `unit` VARCHAR(20),
  `stock` INT DEFAULT 0,
  `minimum_stock` INT NOT NULL DEFAULT 0,
  `target_stock` INT NULL,
  `sellable_stock` INT DEFAULT 0,
  `purchase_price` DECIMAL(15,2) DEFAULT 0,
  `selling_price` DECIMAL(15,2) DEFAULT 0,
  `is_active` TINYINT(1) DEFAULT 1,
  `is_quick_service` TINYINT(1) DEFAULT 0,
  `description` TEXT,
  `receipt_description` VARCHAR(255),
  `barcode` VARCHAR(100) NULL,
  `oem_part_number` VARCHAR(100),
  `alternate_part_numbers` VARCHAR(500),
  `technical_notes` TEXT,
  `verification_status` VARCHAR(20) NOT NULL DEFAULT 'Verified',
  `created_by` VARCHAR(64),
  `verified_by` VARCHAR(64),
  `merged_into_item_id` VARCHAR(64),
  `branch_id` VARCHAR(20),
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `code` (`code`),
  UNIQUE KEY `uq_items_barcode` (`barcode`),
  KEY `idx_type` (`type`),
  KEY `idx_branch` (`branch_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `item_branch_minimums` (
  `item_id` VARCHAR(20) NOT NULL,
  `branch_id` VARCHAR(20) NOT NULL,
  `minimum_stock` INT NOT NULL DEFAULT 0,
  `target_stock` INT NULL,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`item_id`, `branch_id`),
  INDEX `idx_item_branch_minimum_branch` (`branch_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `purchase_requests` (
  `id` VARCHAR(64) NOT NULL PRIMARY KEY,
  `request_number` VARCHAR(40) NOT NULL UNIQUE,
  `branch_id` VARCHAR(20) NOT NULL,
  `supplier_id` VARCHAR(64) NULL,
  `status` VARCHAR(12) NOT NULL DEFAULT 'draft',
  `notes` VARCHAR(255) NOT NULL DEFAULT '',
  `requested_by` VARCHAR(20) NULL,
  `requested_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `ordered_by` VARCHAR(20) NULL,
  `ordered_at` TIMESTAMP NULL,
  `closed_at` TIMESTAMP NULL,
  INDEX `idx_purchase_request_branch_status` (`branch_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `purchase_request_items` (
  `id` VARCHAR(70) NOT NULL PRIMARY KEY,
  `request_id` VARCHAR(64) NOT NULL,
  `item_id` VARCHAR(20) NOT NULL,
  `requested_qty` INT NOT NULL,
  `received_qty` INT NOT NULL DEFAULT 0,
  `note` VARCHAR(255) NOT NULL DEFAULT '',
  INDEX `idx_purchase_request_items_request` (`request_id`),
  INDEX `idx_purchase_request_items_item` (`item_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `purchase_request_sequences` (
  `branch_id` VARCHAR(20) NOT NULL,
  `period` CHAR(6) NOT NULL,
  `last_number` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`branch_id`, `period`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `item_vehicle_brands` (
  `item_id` VARCHAR(64) NOT NULL,
  `vehicle_brand_id` VARCHAR(64) NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`item_id`, `vehicle_brand_id`),
  KEY `idx_ivb_brand` (`vehicle_brand_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `item_substitutes` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `item_id` VARCHAR(64) NOT NULL,
  `substitute_item_id` VARCHAR(64),
  `part_number` VARCHAR(100) NOT NULL,
  `fit_type` VARCHAR(20) NOT NULL DEFAULT 'Exact',
  `notes` VARCHAR(500),
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_isub_item` (`item_id`),
  KEY `idx_isub_substitute` (`substitute_item_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `item_vehicle_compatibilities` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `item_id` VARCHAR(64) NOT NULL,
  `brand_id` VARCHAR(64) NOT NULL,
  `model_id` VARCHAR(64),
  `generation_id` VARCHAR(64),
  `year_from` SMALLINT UNSIGNED,
  `year_to` SMALLINT UNSIGNED,
  `engine_cc` SMALLINT UNSIGNED,
  `engine_type` VARCHAR(20),
  `engine_code` VARCHAR(50),
  `variant` VARCHAR(100),
  `transmission` VARCHAR(20),
  `hvac_type` VARCHAR(30),
  `fitment_status` VARCHAR(20) NOT NULL DEFAULT 'Pending',
  `source` VARCHAR(255),
  `notes` VARCHAR(500),
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_ivc_item` (`item_id`),
  KEY `idx_ivc_vehicle` (`brand_id`, `model_id`, `generation_id`, `engine_cc`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 9. TABEL GROUP MEMBERS (ISI PAKET)
-- ==========================================================
CREATE TABLE IF NOT EXISTS `item_group_members` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `group_item_id` VARCHAR(20) NOT NULL,
  `member_item_id` VARCHAR(20) NOT NULL,
  `member_code` VARCHAR(30),
  `member_name` VARCHAR(200),
  `member_type` VARCHAR(30),
  `qty` INT DEFAULT 1,
  `unit_price` DECIMAL(15,2) DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_group` (`group_item_id`),
  FOREIGN KEY (`group_item_id`) REFERENCES `items`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 10. TABEL WORK ORDERS (ORDER KERJA)
-- ==========================================================
CREATE TABLE IF NOT EXISTS `work_orders` (
  `billing_treatment` VARCHAR(20) NOT NULL DEFAULT 'normal',
  `id` VARCHAR(20) NOT NULL,
  `wo_number` VARCHAR(30) NOT NULL,
  `date` DATE NOT NULL,
  `transaction_time` TIME NOT NULL DEFAULT '00:00:00',
  `backdate_reason` VARCHAR(255),
  `customer_ref_id` VARCHAR(20),
  `customer_id` VARCHAR(50),
  `customer_name` VARCHAR(100),
  `vehicle_ref_id` VARCHAR(20),
  `plate_number` VARCHAR(20),
  `vehicle_info` VARCHAR(200),
  `description` TEXT,
  `complaint_comment` TEXT,
  `quotation_note` TEXT,
  `findings` TEXT,
  `diagnosis_temperature` DECIMAL(6,2) DEFAULT NULL,
  `diagnosis_lp` DECIMAL(8,2) DEFAULT NULL,
  `diagnosis_hp` DECIMAL(8,2) DEFAULT NULL,
  `final_temperature` DECIMAL(6,2) DEFAULT NULL,
  `final_lp` DECIMAL(8,2) DEFAULT NULL,
  `final_hp` DECIMAL(8,2) DEFAULT NULL,
  `total` DECIMAL(15,2) DEFAULT 0,
  `estimate_total` DECIMAL(15,2) DEFAULT NULL,
  `estimated_duration_minutes` SMALLINT UNSIGNED DEFAULT NULL,
  `work_started_at` DATETIME DEFAULT NULL,
  `estimated_completion_at` DATETIME DEFAULT NULL,
  `approved_at` DATE DEFAULT NULL,
  `approved_services_json` LONGTEXT DEFAULT NULL,
  `status_log` JSON NULL,
  `cancel_reason` TEXT NULL,
  `pending_at` DATETIME DEFAULT NULL,
  `pending_until` DATETIME DEFAULT NULL,
  `pending_reason` VARCHAR(255) DEFAULT NULL,
  `status` ENUM('Register', 'Proses', 'Selesai', 'Closed') DEFAULT 'Register',
  `notes` TEXT,
  `invoice_id` VARCHAR(20),
  `invoice_number` VARCHAR(30),
  `branch_id` VARCHAR(20) NOT NULL,
  `created_by` VARCHAR(64) DEFAULT NULL,
  `created_by_name` VARCHAR(150) DEFAULT NULL,
  `continued_from_wo_id` VARCHAR(20) DEFAULT NULL,
  `continued_from_wo_number` VARCHAR(30) DEFAULT NULL,
  `continued_from_branch_name` VARCHAR(100) DEFAULT NULL,
  `continued_to_wo_id` VARCHAR(20) DEFAULT NULL,
  `continued_to_wo_number` VARCHAR(30) DEFAULT NULL,
  `continued_to_branch_name` VARCHAR(100) DEFAULT NULL,
  `continued_at` DATETIME DEFAULT NULL,
  `continued_by` VARCHAR(64) DEFAULT NULL,
  `continued_by_name` VARCHAR(150) DEFAULT NULL,
  `continued_branch_id` VARCHAR(20) DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `wo_number` (`wo_number`),
  KEY `idx_status` (`status`),
  KEY `idx_branch` (`branch_id`),
  FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `work_order_technicians` (
  `wo_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `user_name` VARCHAR(150) NOT NULL,
  `assignment_role` ENUM('primary', 'assistant') NOT NULL DEFAULT 'assistant',
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`wo_id`, `user_id`),
  KEY `idx_work_order_technicians_user` (`user_id`),
  KEY `idx_work_order_technicians_role` (`wo_id`, `assignment_role`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `work_order_notes` (
  `id` VARCHAR(64) NOT NULL PRIMARY KEY,
  `wo_id` VARCHAR(64) NOT NULL,
  `technician_id` VARCHAR(64) DEFAULT NULL,
  `technician_name` VARCHAR(150) NOT NULL,
  `note` TEXT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_work_order_notes_wo_created` (`wo_id`, `created_at`, `id`),
  KEY `idx_work_order_notes_technician` (`technician_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 11. TABEL WO SERVICES (RINCIAN LAYANAN WO)
-- ==========================================================
CREATE TABLE IF NOT EXISTS `work_order_services` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `wo_id` VARCHAR(20) NOT NULL,
  `item_id` VARCHAR(20),
  `code` VARCHAR(30),
  `name` VARCHAR(200) NOT NULL,
  `description` TEXT,
  `price` DECIMAL(15,2) DEFAULT 0,
  `qty` INT DEFAULT 1,
  `subtotal` DECIMAL(15,2) DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_wo` (`wo_id`),
  FOREIGN KEY (`wo_id`) REFERENCES `work_orders`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 12. TABEL SALES INVOICES (FAKTUR PENJUALAN)
-- ==========================================================
CREATE TABLE IF NOT EXISTS `sales_invoices` (
  `billing_treatment` VARCHAR(20) NOT NULL DEFAULT 'normal',
  `id` VARCHAR(20) NOT NULL,
  `invoice_number` VARCHAR(30) NOT NULL,
  `manual_receipt_number` VARCHAR(50) NULL,
  `date` DATE NOT NULL,
  `customer_ref_id` VARCHAR(20),
  `customer_id` VARCHAR(50),
  `customer_name` VARCHAR(100),
  `vehicle_info` VARCHAR(200),
  `description` TEXT,
  `print_note` TEXT,
  `total` DECIMAL(15,2) DEFAULT 0,
  `payment` DECIMAL(15,2) DEFAULT 0,
  `payment_date` DATE,
  `backdate_reason` VARCHAR(255),
  `payment_method` VARCHAR(30) NOT NULL DEFAULT 'Tunai',
  `status` ENUM('Lunas', 'Belum Lunas') DEFAULT 'Belum Lunas',
  `age` INT DEFAULT 0,
  `wo_id` VARCHAR(20),
  `wo_number` VARCHAR(30),
  `branch_id` VARCHAR(20) NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `invoice_number` (`invoice_number`),
  UNIQUE KEY `uniq_sales_manual_receipt_number` (`manual_receipt_number`),
  KEY `idx_status` (`status`),
  KEY `idx_branch` (`branch_id`),
  KEY `idx_date` (`date`),
  FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 13. TABEL SALES INVOICE ITEMS
-- ==========================================================
CREATE TABLE IF NOT EXISTS `sales_invoice_items` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `invoice_id` VARCHAR(20) NOT NULL,
  `item_id` VARCHAR(20),
  `code` VARCHAR(30),
  `name` VARCHAR(200),
  `description` TEXT,
  `price` DECIMAL(15,2) DEFAULT 0,
  `qty` INT DEFAULT 1,
  `subtotal` DECIMAL(15,2) DEFAULT 0,
  KEY `idx_invoice` (`invoice_id`),
  FOREIGN KEY (`invoice_id`) REFERENCES `sales_invoices`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 14. TABEL GOODS RECEIPTS (PENERIMAAN BARANG)
-- ==========================================================
CREATE TABLE IF NOT EXISTS `goods_receipts` (
  `id` VARCHAR(20) NOT NULL,
  `receipt_number` VARCHAR(30) NOT NULL,
  `date` DATE NOT NULL,
  `supplier_id` VARCHAR(20),
  `supplier_name` VARCHAR(100),
  `do_number` VARCHAR(50),
  `shipping_cost` DECIMAL(15,0) NULL,
  `status` ENUM('Draft', 'Diterima', 'Difakturkan', 'Sebagian', 'Batal') DEFAULT 'Draft',
  `notes` TEXT,
  `branch_id` VARCHAR(20) NOT NULL,
  `received_by` VARCHAR(100),
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `receipt_number` (`receipt_number`),
  KEY `idx_status` (`status`),
  KEY `idx_branch` (`branch_id`),
  FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`),
  FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 15. TABEL GOODS RECEIPT ITEMS
-- ==========================================================
CREATE TABLE IF NOT EXISTS `goods_receipt_items` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `receipt_id` VARCHAR(20) NOT NULL,
  `item_id` VARCHAR(20) NOT NULL,
  `item_code` VARCHAR(30),
  `item_name` VARCHAR(200),
  `qty` INT DEFAULT 0,
  `unit` VARCHAR(20),
  `qty_invoiced` INT DEFAULT 0,
  KEY `idx_receipt` (`receipt_id`),
  KEY `idx_item` (`item_id`),
  FOREIGN KEY (`receipt_id`) REFERENCES `goods_receipts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Nomor antrian penerimaan per cabang dan tahun. Baris ini dikunci saat
-- penyimpanan agar dua perangkat tidak pernah memperoleh nomor yang sama.
CREATE TABLE IF NOT EXISTS `goods_receipt_sequences` (
  `branch_id` VARCHAR(20) NOT NULL,
  `receipt_year` SMALLINT UNSIGNED NOT NULL,
  `last_number` INT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`branch_id`, `receipt_year`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 16. TABEL PURCHASE INVOICES (FAKTUR PEMBELIAN)
-- ==========================================================
CREATE TABLE IF NOT EXISTS `purchase_invoices` (
  `id` VARCHAR(20) NOT NULL,
  `invoice_number` VARCHAR(30) NOT NULL,
  `date` DATE NOT NULL,
  `due_date` DATE,
  `supplier_id` VARCHAR(20),
  `supplier_name` VARCHAR(100),
  `supplier_invoice_number` VARCHAR(100),
  `subtotal` DECIMAL(15,2) DEFAULT 0,
  `discount` DECIMAL(15,2) DEFAULT 0,
  `tax` DECIMAL(15,2) DEFAULT 0,
  `total` DECIMAL(15,2) DEFAULT 0,
  `paid_amount` DECIMAL(15,2) DEFAULT 0,
  `status` ENUM('Belum Lunas', 'Sebagian', 'Lunas', 'Batal') DEFAULT 'Belum Lunas',
  `notes` TEXT,
  `branch_id` VARCHAR(20) NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `invoice_number` (`invoice_number`),
  KEY `idx_status` (`status`),
  KEY `idx_branch` (`branch_id`),
  FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`),
  FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 17. TABEL PURCHASE INVOICE ITEMS
-- ==========================================================
CREATE TABLE IF NOT EXISTS `purchase_invoice_items` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `invoice_id` VARCHAR(20) NOT NULL,
  `receipt_id` VARCHAR(20),
  `receipt_number` VARCHAR(30),
  `item_id` VARCHAR(20),
  `item_code` VARCHAR(30),
  `item_name` VARCHAR(200),
  `qty` INT DEFAULT 0,
  `unit` VARCHAR(20),
  `unit_price` DECIMAL(15,2) DEFAULT 0,
  `discount` DECIMAL(15,2) DEFAULT 0,
  `subtotal` DECIMAL(15,2) DEFAULT 0,
  KEY `idx_invoice` (`invoice_id`),
  FOREIGN KEY (`invoice_id`) REFERENCES `purchase_invoices`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 18. TABEL PURCHASE PAYMENTS (PEMBAYARAN HUTANG)
-- ==========================================================
CREATE TABLE IF NOT EXISTS `purchase_payments` (
  `id` VARCHAR(20) NOT NULL,
  `payment_number` VARCHAR(30) NOT NULL,
  `invoice_id` VARCHAR(20) NOT NULL,
  `date` DATE NOT NULL,
  `amount` DECIMAL(15,2) DEFAULT 0,
  `payment_method` ENUM('Kas', 'Transfer Bank', 'Cek', 'Lainnya') DEFAULT 'Kas',
  `bank_account` VARCHAR(100),
  `notes` TEXT,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_invoice` (`invoice_id`),
  FOREIGN KEY (`invoice_id`) REFERENCES `purchase_invoices`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 24. STOK OPNAME - PERINTAH
-- ==========================================================
CREATE TABLE IF NOT EXISTS `stock_count_orders` (
  `id` VARCHAR(30) NOT NULL PRIMARY KEY,
  `order_number` VARCHAR(40) NOT NULL UNIQUE,
  `order_date` DATE NOT NULL,
  `start_date` DATE NOT NULL,
  `end_date` DATE NOT NULL,
  `warehouse_id` VARCHAR(20) NOT NULL,
  `branch_id` VARCHAR(20) NOT NULL,
  `category_id` VARCHAR(20) NULL,
  `include_zero_unused` TINYINT(1) NOT NULL DEFAULT 1,
  `assigned_user_id` VARCHAR(20) NOT NULL,
  `assigned_user_name` VARCHAR(120) NOT NULL,
  `status` VARCHAR(30) NOT NULL DEFAULT 'Menunggu Eksekusi',
  `notes` VARCHAR(255) NOT NULL DEFAULT '',
  `created_by` VARCHAR(20) NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `completed_at` DATETIME NULL,
  KEY `idx_stock_count_order_date` (`start_date`),
  KEY `idx_stock_count_order_status` (`status`),
  KEY `idx_stock_count_order_warehouse` (`warehouse_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 25. STOK OPNAME - HASIL
-- ==========================================================
CREATE TABLE IF NOT EXISTS `stock_count_results` (
  `id` VARCHAR(30) NOT NULL PRIMARY KEY,
  `result_number` VARCHAR(40) NOT NULL UNIQUE,
  `order_id` VARCHAR(30) NOT NULL UNIQUE,
  `result_date` DATE NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'Draft',
  `adjustment_id` VARCHAR(30) NULL UNIQUE,
  `adjustment_number` VARCHAR(40) NULL,
  `notes` VARCHAR(255) NOT NULL DEFAULT '',
  `created_by` VARCHAR(20) NULL,
  `posted_by` VARCHAR(20) NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `posted_at` DATETIME NULL,
  KEY `idx_stock_count_result_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- 26. STOK OPNAME - RINCIAN HASIL
-- ==========================================================
CREATE TABLE IF NOT EXISTS `stock_count_result_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `result_id` VARCHAR(30) NOT NULL,
  `item_id` VARCHAR(20) NOT NULL,
  `item_code` VARCHAR(80) NOT NULL,
  `item_name` VARCHAR(255) NOT NULL,
  `category_name` VARCHAR(120) NOT NULL DEFAULT '',
  `unit` VARCHAR(30) NOT NULL DEFAULT '',
  `system_quantity` INT NOT NULL DEFAULT 0,
  `system_version` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `movement_in` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `movement_out` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `is_manual` TINYINT(1) NOT NULL DEFAULT 0,
  `added_by` VARCHAR(20) NULL,
  `added_at` DATETIME NULL,
  `count_1` INT NULL,
  `count_2` INT NULL,
  `final_quantity` INT NULL,
  `variance` INT NULL,
  UNIQUE KEY `uq_stock_count_result_item` (`result_id`,`item_id`),
  KEY `idx_stock_count_result_parent` (`result_id`),
  KEY `idx_stock_count_result_item` (`item_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- SELESAI
-- ==========================================================
-- Total: 26 tabel
-- Cek dengan: SHOW TABLES;
