-- Apply once to the existing CRM database (use the database configured in .env).
CREATE TABLE pos_catalog (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  kind ENUM('service','product','package') NOT NULL,
  price DECIMAL(12,2) NOT NULL,
  gst_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  commission_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  item_code VARCHAR(60) NULL,
  category VARCHAR(100) NULL,
  description TEXT NULL,
  unit VARCHAR(30) NOT NULL DEFAULT 'pcs',
  minimum_stock INT UNSIGNED NOT NULL DEFAULT 0,
  stock INT UNSIGNED NOT NULL DEFAULT 0,
  service_id INT UNSIGNED NULL,
  sessions INT UNSIGNED NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  FOREIGN KEY (service_id) REFERENCES pos_catalog(id)
) ENGINE=InnoDB;

CREATE TABLE pos_stock_adjustments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  catalog_id INT UNSIGNED NOT NULL,
  previous_stock INT UNSIGNED NOT NULL,
  adjustment INT NOT NULL,
  new_stock INT UNSIGNED NOT NULL,
  reason VARCHAR(250) NULL,
  staff_id INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (catalog_id) REFERENCES pos_catalog(id),
  FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE SET NULL,
  INDEX (catalog_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE pos_invoices (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_no VARCHAR(40) NULL UNIQUE,
  request_key VARCHAR(80) NOT NULL UNIQUE,
  order_id INT UNSIGNED NULL UNIQUE,
  client_id INT UNSIGNED NULL,
  appointment_id INT UNSIGNED NULL UNIQUE,
  cashier_id INT UNSIGNED NOT NULL,
  client_name VARCHAR(150) NOT NULL,
  client_phone VARCHAR(30) NULL,
  subtotal DECIMAL(14,2) NOT NULL,
  discount DECIMAL(14,2) NOT NULL,
  tax DECIMAL(14,2) NOT NULL,
  total DECIMAL(14,2) NOT NULL,
  status ENUM('paid','refunded') NOT NULL DEFAULT 'paid',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (client_id) REFERENCES clients(id),
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (appointment_id) REFERENCES appointments(id),
  FOREIGN KEY (cashier_id) REFERENCES staff(id),
  INDEX (client_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE pos_lines (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_id BIGINT UNSIGNED NOT NULL,
  catalog_id INT UNSIGNED NOT NULL,
  name VARCHAR(150) NOT NULL,
  kind ENUM('service','product','package') NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_price DECIMAL(12,2) NOT NULL,
  discount DECIMAL(14,2) NOT NULL,
  gst_percent DECIMAL(5,2) NOT NULL,
  tax DECIMAL(14,2) NOT NULL,
  total DECIMAL(14,2) NOT NULL,
  staff_id INT UNSIGNED NULL,
  commission DECIMAL(14,2) NOT NULL,
  FOREIGN KEY (invoice_id) REFERENCES pos_invoices(id),
  FOREIGN KEY (catalog_id) REFERENCES pos_catalog(id),
  FOREIGN KEY (staff_id) REFERENCES staff(id)
) ENGINE=InnoDB;

CREATE TABLE pos_payments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_id BIGINT UNSIGNED NOT NULL,
  method ENUM('cash','upi','card') NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  reference VARCHAR(150) NULL,
  FOREIGN KEY (invoice_id) REFERENCES pos_invoices(id)
) ENGINE=InnoDB;

CREATE TABLE pos_entitlements (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  client_id INT UNSIGNED NOT NULL,
  invoice_id BIGINT UNSIGNED NOT NULL,
  service_id INT UNSIGNED NOT NULL,
  issued INT UNSIGNED NOT NULL,
  remaining INT UNSIGNED NOT NULL,
  voided BOOLEAN NOT NULL DEFAULT FALSE,
  FOREIGN KEY (client_id) REFERENCES clients(id),
  FOREIGN KEY (invoice_id) REFERENCES pos_invoices(id),
  FOREIGN KEY (service_id) REFERENCES pos_catalog(id)
) ENGINE=InnoDB;

CREATE TABLE pos_redemptions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_id BIGINT UNSIGNED NOT NULL,
  entitlement_id BIGINT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  FOREIGN KEY (invoice_id) REFERENCES pos_invoices(id),
  FOREIGN KEY (entitlement_id) REFERENCES pos_entitlements(id)
) ENGINE=InnoDB;

CREATE TABLE pos_refunds (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_id BIGINT UNSIGNED NOT NULL UNIQUE,
  credit_note_no VARCHAR(48) NOT NULL UNIQUE,
  staff_id INT UNSIGNED NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  reason VARCHAR(250) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (invoice_id) REFERENCES pos_invoices(id),
  FOREIGN KEY (staff_id) REFERENCES staff(id)
) ENGINE=InnoDB;
