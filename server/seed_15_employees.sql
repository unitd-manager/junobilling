-- Adds 15 active cashier accounts for Counter staff assignments.
-- Temporary password for all accounts: ChangeMe@2027 (change after first login).
USE crm_db;

INSERT INTO staff (staff_code, name, email, password_hash, role, status)
SELECT seed.staff_code, seed.name, seed.email, seed.password_hash, seed.role, seed.status
FROM (
  SELECT 'EMP-SEED-001' AS staff_code, 'Aarav Sharma' AS name, 'aarav.sharma@example.com' AS email, '$2b$10$oXUw0ctag6en1x5FEN88K.wqEHbgQceF7knXCatCsvBrtAuGfML8W' AS password_hash, 'cashier' AS role, 'active' AS status
  UNION ALL SELECT 'EMP-SEED-002', 'Ananya Patel', 'ananya.patel@example.com', '$2b$10$oXUw0ctag6en1x5FEN88K.wqEHbgQceF7knXCatCsvBrtAuGfML8W', 'cashier', 'active'
  UNION ALL SELECT 'EMP-SEED-003', 'Arjun Kumar', 'arjun.kumar@example.com', '$2b$10$oXUw0ctag6en1x5FEN88K.wqEHbgQceF7knXCatCsvBrtAuGfML8W', 'cashier', 'active'
  UNION ALL SELECT 'EMP-SEED-004', 'Diya Reddy', 'diya.reddy@example.com', '$2b$10$oXUw0ctag6en1x5FEN88K.wqEHbgQceF7knXCatCsvBrtAuGfML8W', 'cashier', 'active'
  UNION ALL SELECT 'EMP-SEED-005', 'Ishaan Nair', 'ishaan.nair@example.com', '$2b$10$oXUw0ctag6en1x5FEN88K.wqEHbgQceF7knXCatCsvBrtAuGfML8W', 'cashier', 'active'
  UNION ALL SELECT 'EMP-SEED-006', 'Kavya Iyer', 'kavya.iyer@example.com', '$2b$10$oXUw0ctag6en1x5FEN88K.wqEHbgQceF7knXCatCsvBrtAuGfML8W', 'cashier', 'active'
  UNION ALL SELECT 'EMP-SEED-007', 'Kabir Singh', 'kabir.singh@example.com', '$2b$10$oXUw0ctag6en1x5FEN88K.wqEHbgQceF7knXCatCsvBrtAuGfML8W', 'cashier', 'active'
  UNION ALL SELECT 'EMP-SEED-008', 'Meera Joshi', 'meera.joshi@example.com', '$2b$10$oXUw0ctag6en1x5FEN88K.wqEHbgQceF7knXCatCsvBrtAuGfML8W', 'cashier', 'active'
  UNION ALL SELECT 'EMP-SEED-009', 'Rohan Verma', 'rohan.verma@example.com', '$2b$10$oXUw0ctag6en1x5FEN88K.wqEHbgQceF7knXCatCsvBrtAuGfML8W', 'cashier', 'active'
  UNION ALL SELECT 'EMP-SEED-010', 'Saanvi Rao', 'saanvi.rao@example.com', '$2b$10$oXUw0ctag6en1x5FEN88K.wqEHbgQceF7knXCatCsvBrtAuGfML8W', 'cashier', 'active'
  UNION ALL SELECT 'EMP-SEED-011', 'Vihaan Das', 'vihaan.das@example.com', '$2b$10$oXUw0ctag6en1x5FEN88K.wqEHbgQceF7knXCatCsvBrtAuGfML8W', 'cashier', 'active'
  UNION ALL SELECT 'EMP-SEED-012', 'Aadhya Menon', 'aadhya.menon@example.com', '$2b$10$oXUw0ctag6en1x5FEN88K.wqEHbgQceF7knXCatCsvBrtAuGfML8W', 'cashier', 'active'
  UNION ALL SELECT 'EMP-SEED-013', 'Reyansh Shah', 'reyansh.shah@example.com', '$2b$10$oXUw0ctag6en1x5FEN88K.wqEHbgQceF7knXCatCsvBrtAuGfML8W', 'cashier', 'active'
  UNION ALL SELECT 'EMP-SEED-014', 'Ira Fernandes', 'ira.fernandes@example.com', '$2b$10$oXUw0ctag6en1x5FEN88K.wqEHbgQceF7knXCatCsvBrtAuGfML8W', 'cashier', 'active'
  UNION ALL SELECT 'EMP-SEED-015', 'Dev Malhotra', 'dev.malhotra@example.com', '$2b$10$oXUw0ctag6en1x5FEN88K.wqEHbgQceF7knXCatCsvBrtAuGfML8W', 'cashier', 'active'
) AS seed
WHERE NOT EXISTS (
  SELECT 1 FROM staff existing
  WHERE existing.email = seed.email OR existing.staff_code = seed.staff_code
);
