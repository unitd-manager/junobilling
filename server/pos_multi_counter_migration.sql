-- Apply once after crm_schema.sql, pos_schema.sql, pos_order_integration.sql,
-- and inventory_procurement_upgrade.sql.
ALTER TABLE staff
  MODIFY role ENUM('admin','manager','supervisor','cashier','staff') NOT NULL DEFAULT 'staff';

ALTER TABLE pos_catalog
  MODIFY stock INT NOT NULL DEFAULT 0;

CREATE TABLE pos_counters (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  counter_code VARCHAR(24) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  network_status ENUM('online','offline') NOT NULL DEFAULT 'online',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT INTO pos_counters (counter_code,name) VALUES ('MAIN','Main Billing');

CREATE TABLE pos_counter_assignments (
  counter_id INT UNSIGNED NOT NULL,
  staff_id INT UNSIGNED NOT NULL,
  assigned_by INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (counter_id,staff_id),
  FOREIGN KEY (counter_id) REFERENCES pos_counters(id) ON DELETE CASCADE,
  FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  FOREIGN KEY (assigned_by) REFERENCES staff(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE staff_sessions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  session_id CHAR(36) NOT NULL UNIQUE,
  staff_id INT UNSIGNED NOT NULL,
  counter_id INT UNSIGNED NULL,
  ip_address VARCHAR(45) NULL,
  device_info VARCHAR(500) NULL,
  logged_in_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  logged_out_at DATETIME NULL,
  FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  FOREIGN KEY (counter_id) REFERENCES pos_counters(id) ON DELETE SET NULL,
  INDEX (staff_id,logged_out_at),
  INDEX (expires_at)
) ENGINE=InnoDB;

CREATE TABLE pos_shifts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  counter_id INT UNSIGNED NOT NULL,
  staff_id INT UNSIGNED NOT NULL,
  session_id CHAR(36) NOT NULL,
  opening_cash DECIMAL(14,2) NOT NULL DEFAULT 0,
  actual_cash DECIMAL(14,2) NULL,
  expected_cash DECIMAL(14,2) NULL,
  cash_difference DECIMAL(14,2) NULL,
  status ENUM('open','closed') NOT NULL DEFAULT 'open',
  opened_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_at DATETIME NULL,
  close_note VARCHAR(500) NULL,
  active_counter_id INT UNSIGNED GENERATED ALWAYS AS (IF(status='open',counter_id,NULL)) STORED,
  UNIQUE KEY uq_pos_one_open_shift_per_counter (active_counter_id),
  FOREIGN KEY (counter_id) REFERENCES pos_counters(id),
  FOREIGN KEY (staff_id) REFERENCES staff(id),
  FOREIGN KEY (session_id) REFERENCES staff_sessions(session_id),
  INDEX (staff_id,status,opened_at)
) ENGINE=InnoDB;

CREATE TABLE pos_cash_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  shift_id BIGINT UNSIGNED NOT NULL,
  staff_id INT UNSIGNED NOT NULL,
  event_type ENUM('deposit','withdrawal') NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  note VARCHAR(250) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (shift_id) REFERENCES pos_shifts(id),
  FOREIGN KEY (staff_id) REFERENCES staff(id),
  INDEX (shift_id,created_at)
) ENGINE=InnoDB;

CREATE TABLE pos_carts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  cart_ref VARCHAR(60) NOT NULL UNIQUE,
  staff_id INT UNSIGNED NOT NULL,
  counter_id INT UNSIGNED NOT NULL,
  shift_id BIGINT UNSIGNED NOT NULL,
  session_id CHAR(36) NOT NULL,
  client_id INT UNSIGNED NULL,
  appointment_id INT UNSIGNED NULL,
  discount DECIMAL(14,2) NOT NULL DEFAULT 0,
  note VARCHAR(500) NULL,
  status ENUM('draft','held','completed','cancelled','transferred') NOT NULL DEFAULT 'draft',
  version INT UNSIGNED NOT NULL DEFAULT 1,
  draft_marker TINYINT GENERATED ALWAYS AS (IF(status='draft',1,NULL)) STORED,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_pos_draft_per_session_counter (session_id,counter_id,draft_marker),
  FOREIGN KEY (staff_id) REFERENCES staff(id),
  FOREIGN KEY (counter_id) REFERENCES pos_counters(id),
  FOREIGN KEY (shift_id) REFERENCES pos_shifts(id),
  FOREIGN KEY (session_id) REFERENCES staff_sessions(session_id),
  FOREIGN KEY (client_id) REFERENCES clients(id),
  FOREIGN KEY (appointment_id) REFERENCES appointments(id),
  INDEX (counter_id,status,updated_at),
  INDEX (staff_id,status,updated_at)
) ENGINE=InnoDB;

CREATE TABLE pos_cart_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  cart_id BIGINT UNSIGNED NOT NULL,
  catalog_id INT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  staff_id INT UNSIGNED NULL,
  entitlement_id BIGINT UNSIGNED NULL,
  FOREIGN KEY (cart_id) REFERENCES pos_carts(id) ON DELETE CASCADE,
  FOREIGN KEY (catalog_id) REFERENCES pos_catalog(id),
  FOREIGN KEY (staff_id) REFERENCES staff(id),
  FOREIGN KEY (entitlement_id) REFERENCES pos_entitlements(id),
  INDEX (cart_id)
) ENGINE=InnoDB;

ALTER TABLE pos_invoices
  MODIFY COLUMN status ENUM('paid','partial','unpaid','refunded') NOT NULL DEFAULT 'paid',
  ADD COLUMN paid_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER total,
  ADD COLUMN balance_due DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER paid_amount,
  ADD COLUMN counter_id INT UNSIGNED NULL AFTER order_id,
  ADD COLUMN shift_id BIGINT UNSIGNED NULL AFTER counter_id,
  ADD COLUMN session_id CHAR(36) NULL AFTER shift_id,
  ADD COLUMN cart_id BIGINT UNSIGNED NULL UNIQUE AFTER session_id,
  ADD CONSTRAINT fk_pos_invoice_counter FOREIGN KEY (counter_id) REFERENCES pos_counters(id),
  ADD CONSTRAINT fk_pos_invoice_shift FOREIGN KEY (shift_id) REFERENCES pos_shifts(id),
  ADD CONSTRAINT fk_pos_invoice_session FOREIGN KEY (session_id) REFERENCES staff_sessions(session_id),
  ADD CONSTRAINT fk_pos_invoice_cart FOREIGN KEY (cart_id) REFERENCES pos_carts(id);

UPDATE pos_invoices SET paid_amount=total,balance_due=0 WHERE status='paid';

ALTER TABLE pos_payments
  MODIFY method ENUM('cash','upi','card','bank_transfer','credit') NOT NULL,
  ADD COLUMN transaction_ref VARCHAR(60) NULL UNIQUE AFTER invoice_id,
  ADD COLUMN staff_id INT UNSIGNED NULL AFTER reference,
  ADD COLUMN counter_id INT UNSIGNED NULL AFTER staff_id,
  ADD COLUMN shift_id BIGINT UNSIGNED NULL AFTER counter_id,
  ADD COLUMN status ENUM('paid','pending','failed','refunded') NOT NULL DEFAULT 'paid' AFTER counter_id,
  ADD COLUMN paid_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP AFTER status,
  ADD CONSTRAINT fk_pos_payment_staff FOREIGN KEY (staff_id) REFERENCES staff(id),
  ADD CONSTRAINT fk_pos_payment_counter FOREIGN KEY (counter_id) REFERENCES pos_counters(id),
  ADD CONSTRAINT fk_pos_payment_shift FOREIGN KEY (shift_id) REFERENCES pos_shifts(id);

CREATE TABLE pos_stock_movements (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  catalog_id INT UNSIGNED NOT NULL,
  invoice_id BIGINT UNSIGNED NULL,
  counter_id INT UNSIGNED NULL,
  shift_id BIGINT UNSIGNED NULL,
  staff_id INT UNSIGNED NULL,
  movement_type ENUM('sale','refund','adjustment','import','purchase') NOT NULL,
  quantity_change INT NOT NULL,
  stock_after INT NOT NULL,
  reference VARCHAR(80) NULL,
  note VARCHAR(250) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (catalog_id) REFERENCES pos_catalog(id),
  FOREIGN KEY (invoice_id) REFERENCES pos_invoices(id),
  FOREIGN KEY (counter_id) REFERENCES pos_counters(id),
  FOREIGN KEY (shift_id) REFERENCES pos_shifts(id),
  FOREIGN KEY (staff_id) REFERENCES staff(id),
  INDEX (catalog_id,created_at),
  INDEX (counter_id,created_at)
) ENGINE=InnoDB;

CREATE TABLE pos_audit_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  staff_id INT UNSIGNED NULL,
  session_id CHAR(36) NULL,
  counter_id INT UNSIGNED NULL,
  action VARCHAR(80) NOT NULL,
  transaction_ref VARCHAR(80) NULL,
  previous_value JSON NULL,
  new_value JSON NULL,
  reason VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE SET NULL,
  FOREIGN KEY (session_id) REFERENCES staff_sessions(session_id) ON DELETE SET NULL,
  FOREIGN KEY (counter_id) REFERENCES pos_counters(id) ON DELETE SET NULL,
  INDEX (created_at),
  INDEX (staff_id,created_at),
  INDEX (counter_id,created_at)
) ENGINE=InnoDB;

CREATE TABLE pos_settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  setting_value VARCHAR(250) NOT NULL,
  updated_by INT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (updated_by) REFERENCES staff(id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT INTO pos_settings (setting_key,setting_value) VALUES
  ('allow_negative_stock','0'),
  ('credit_payments_enabled','0'),
  ('multiple_staff_sessions','1'),
  ('session_timeout_minutes','480'),
  ('invoice_prefix','JUNO');
