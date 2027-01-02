-- Apply once to databases that already have pos_schema.sql and procurement_schema.sql.
ALTER TABLE pos_catalog
  ADD COLUMN item_code VARCHAR(60) NULL AFTER commission_percent,
  ADD COLUMN category VARCHAR(100) NULL AFTER item_code,
  ADD COLUMN description TEXT NULL AFTER category,
  ADD COLUMN unit VARCHAR(30) NOT NULL DEFAULT 'pcs' AFTER item_code,
  ADD COLUMN minimum_stock INT UNSIGNED NOT NULL DEFAULT 0 AFTER unit;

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

ALTER TABLE purchase_orders
  ADD COLUMN payment_status ENUM('unpaid','partial','paid') NOT NULL DEFAULT 'unpaid' AFTER paid_amount;

UPDATE purchase_orders
SET payment_status=CASE
  WHEN total > 0 AND paid_amount >= total THEN 'paid'
  WHEN paid_amount > 0 THEN 'partial'
  ELSE 'unpaid'
END;
