-- Apply once to databases that already have the CRM and POS schemas.
-- Fresh installs get these fields from crm_schema.sql and pos_schema.sql.
ALTER TABLE orders
  MODIFY client_id INT UNSIGNED NULL;

ALTER TABLE order_items
  ADD COLUMN catalog_id INT UNSIGNED NULL AFTER order_id,
  ADD COLUMN item_kind ENUM('service','product','package') NULL AFTER catalog_id,
  ADD COLUMN discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER line_total,
  ADD COLUMN gst_percent DECIMAL(5,2) NOT NULL DEFAULT 0 AFTER discount_amount,
  ADD COLUMN tax_amount DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER gst_percent,
  ADD COLUMN total_amount DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER tax_amount,
  ADD COLUMN staff_id INT UNSIGNED NULL AFTER total_amount,
  ADD COLUMN commission DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER staff_id;

ALTER TABLE pos_invoices
  ADD COLUMN order_id INT UNSIGNED NULL UNIQUE AFTER request_key,
  ADD CONSTRAINT fk_pos_invoice_order FOREIGN KEY (order_id) REFERENCES orders(id);
