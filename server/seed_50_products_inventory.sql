-- Adds 50 sample retail products with opening inventory to pos_catalog.
-- The Inventory module reads product stock from this table.
-- Safe to run again: an item_code that already exists is skipped.
USE crm_db;

START TRANSACTION;

INSERT INTO pos_catalog
  (name,kind,price,gst_percent,commission_percent,item_code,category,description,unit,minimum_stock,stock,active)
SELECT
  seed.name,'product',seed.price,seed.gst_percent,0,seed.item_code,seed.category,
  seed.description,seed.unit,seed.minimum_stock,seed.stock,TRUE
FROM (
  SELECT 'Nourish Daily Shampoo 200ml' AS name, 249.00 AS price, 18.00 AS gst_percent, 'SEED50-001' AS item_code, 'Hair Care' AS category, 'Gentle daily cleansing shampoo, 200 ml.' AS description, 'bottle' AS unit, 8 AS minimum_stock, 36 AS stock
  UNION ALL SELECT 'Nourish Repair Conditioner 200ml',329.00,18.00,'SEED50-002','Hair Care','Repair conditioner for dry and damaged hair, 200 ml.','bottle',8,28
  UNION ALL SELECT 'Argan Smooth Hair Serum 100ml',399.00,18.00,'SEED50-003','Hair Care','Smoothing serum with argan oil, 100 ml.','bottle',6,20
  UNION ALL SELECT 'Coconut Hair Oil 200ml',185.00,18.00,'SEED50-004','Hair Care','Nourishing coconut hair oil, 200 ml.','bottle',10,42
  UNION ALL SELECT 'Herbal Hair Mask 250g',449.00,18.00,'SEED50-005','Hair Care','Deep conditioning herbal hair mask, 250 g.','jar',5,18
  UNION ALL SELECT 'Anti Dandruff Shampoo 200ml',279.00,18.00,'SEED50-006','Hair Care','Cooling anti dandruff shampoo, 200 ml.','bottle',8,30
  UNION ALL SELECT 'Keratin Leave In Cream 150ml',365.00,18.00,'SEED50-007','Hair Care','Leave in keratin cream for frizz control, 150 ml.','tube',5,16
  UNION ALL SELECT 'Heat Protect Spray 150ml',425.00,18.00,'SEED50-008','Hair Care','Heat protection spray for styling, 150 ml.','bottle',5,14
  UNION ALL SELECT 'Volumizing Hair Mousse 200ml',389.00,18.00,'SEED50-009','Hair Styling','Light hold volumizing mousse, 200 ml.','can',4,12
  UNION ALL SELECT 'Flexible Hold Hair Spray 250ml',349.00,18.00,'SEED50-010','Hair Styling','Flexible hold finishing spray, 250 ml.','can',5,18
  UNION ALL SELECT 'Matte Styling Wax 100g',299.00,18.00,'SEED50-011','Hair Styling','Matte finish styling wax, 100 g.','jar',5,22
  UNION ALL SELECT 'Hair Color Natural Black 60g',220.00,18.00,'SEED50-012','Hair Color','Permanent hair color cream, natural black, 60 g.','box',10,45
  UNION ALL SELECT 'Hair Color Dark Brown 60g',220.00,18.00,'SEED50-013','Hair Color','Permanent hair color cream, dark brown, 60 g.','box',8,34
  UNION ALL SELECT 'Hair Color Burgundy 60g',235.00,18.00,'SEED50-014','Hair Color','Permanent hair color cream, burgundy, 60 g.','box',6,20
  UNION ALL SELECT 'Developer Cream 20 Volume 500ml',310.00,18.00,'SEED50-015','Hair Color','Cream developer, 20 volume, 500 ml.','bottle',6,24
  UNION ALL SELECT 'Developer Cream 30 Volume 500ml',325.00,18.00,'SEED50-016','Hair Color','Cream developer, 30 volume, 500 ml.','bottle',6,18
  UNION ALL SELECT 'Foil Highlights Pack 100 Sheets',499.00,18.00,'SEED50-017','Salon Supplies','Pre-cut salon foil sheets for highlights.','pack',3,9
  UNION ALL SELECT 'Disposable Salon Cape',95.00,18.00,'SEED50-018','Salon Supplies','Single use protective salon cape.','piece',20,100
  UNION ALL SELECT 'Nitrile Gloves Medium 100 Pack',399.00,18.00,'SEED50-019','Salon Supplies','Powder free nitrile gloves, medium, 100 pieces.','box',5,16
  UNION ALL SELECT 'Nitrile Gloves Large 100 Pack',399.00,18.00,'SEED50-020','Salon Supplies','Powder free nitrile gloves, large, 100 pieces.','box',5,14
  UNION ALL SELECT 'Cotton Pads 100 Pack',89.00,18.00,'SEED50-021','Salon Supplies','Soft cosmetic cotton pads, 100 pieces.','pack',12,60
  UNION ALL SELECT 'Facial Tissue 2 Ply 100 Sheets',75.00,18.00,'SEED50-022','Salon Supplies','Two ply facial tissues, 100 sheets.','box',15,72
  UNION ALL SELECT 'Wax Strips Large 20 Pack',149.00,18.00,'SEED50-023','Waxing','Ready to use large wax strips, 20 pieces.','pack',10,40
  UNION ALL SELECT 'Wax Strips Small 20 Pack',129.00,18.00,'SEED50-024','Waxing','Ready to use small wax strips, 20 pieces.','pack',10,36
  UNION ALL SELECT 'Aloe Vera Wax 800g',349.00,18.00,'SEED50-025','Waxing','Aloe vera cream wax for salon use, 800 g.','jar',5,18
  UNION ALL SELECT 'Rose Cream Wax 800g',349.00,18.00,'SEED50-026','Waxing','Rose cream wax for salon use, 800 g.','jar',5,15
  UNION ALL SELECT 'Pre Wax Cleanser 250ml',225.00,18.00,'SEED50-027','Waxing','Pre wax skin cleansing lotion, 250 ml.','bottle',4,12
  UNION ALL SELECT 'Post Wax Soothing Lotion 250ml',265.00,18.00,'SEED50-028','Waxing','Post wax soothing lotion, 250 ml.','bottle',4,12
  UNION ALL SELECT 'Daily Face Cleanser 150ml',299.00,18.00,'SEED50-029','Skin Care','Mild face cleanser for daily use, 150 ml.','tube',8,30
  UNION ALL SELECT 'Hydrating Face Moisturizer 100ml',349.00,18.00,'SEED50-030','Skin Care','Lightweight hydrating face moisturizer, 100 ml.','tube',8,26
  UNION ALL SELECT 'SPF 50 Sunscreen 100ml',499.00,18.00,'SEED50-031','Skin Care','Broad spectrum SPF 50 sunscreen, 100 ml.','tube',6,20
  UNION ALL SELECT 'Vitamin C Face Serum 30ml',599.00,18.00,'SEED50-032','Skin Care','Vitamin C facial serum, 30 ml.','bottle',5,16
  UNION ALL SELECT 'Clay Face Mask 100g',279.00,18.00,'SEED50-033','Skin Care','Purifying clay face mask, 100 g.','jar',5,18
  UNION ALL SELECT 'Under Eye Gel 20ml',325.00,18.00,'SEED50-034','Skin Care','Cooling under eye gel, 20 ml.','tube',4,14
  UNION ALL SELECT 'Makeup Remover 150ml',259.00,18.00,'SEED50-035','Skin Care','Gentle makeup remover, 150 ml.','bottle',5,18
  UNION ALL SELECT 'Rose Water Toner 200ml',189.00,18.00,'SEED50-036','Skin Care','Refreshing rose water toner, 200 ml.','bottle',8,32
  UNION ALL SELECT 'Nail Polish Classic Red 10ml',125.00,18.00,'SEED50-037','Nail Care','Gloss finish classic red nail polish, 10 ml.','bottle',12,48
  UNION ALL SELECT 'Nail Polish Nude Beige 10ml',125.00,18.00,'SEED50-038','Nail Care','Gloss finish nude beige nail polish, 10 ml.','bottle',12,42
  UNION ALL SELECT 'Nail Polish Remover 100ml',99.00,18.00,'SEED50-039','Nail Care','Acetone nail polish remover, 100 ml.','bottle',10,38
  UNION ALL SELECT 'Base Coat Nail Polish 10ml',139.00,18.00,'SEED50-040','Nail Care','Protective nail polish base coat, 10 ml.','bottle',8,30
  UNION ALL SELECT 'Top Coat Nail Polish 10ml',149.00,18.00,'SEED50-041','Nail Care','High shine nail polish top coat, 10 ml.','bottle',8,28
  UNION ALL SELECT 'Cuticle Oil 15ml',179.00,18.00,'SEED50-042','Nail Care','Nourishing cuticle oil, 15 ml.','bottle',5,18
  UNION ALL SELECT 'Manicure Nail File 10 Pack',99.00,18.00,'SEED50-043','Nail Care','Salon nail files, 10 pieces.','pack',10,44
  UNION ALL SELECT 'Wooden Spatula 100 Pack',119.00,18.00,'SEED50-044','Salon Supplies','Disposable wooden spatulas, 100 pieces.','pack',8,36
  UNION ALL SELECT 'Shampoo Pump Dispenser',85.00,18.00,'SEED50-045','Salon Supplies','Reusable pump dispenser for salon bottles.','piece',6,24
  UNION ALL SELECT 'Microfiber Hair Towel',249.00,18.00,'SEED50-046','Salon Supplies','Quick dry microfiber salon towel.','piece',8,32
  UNION ALL SELECT 'Wide Tooth Detangling Comb',129.00,18.00,'SEED50-047','Hair Styling','Wide tooth comb for detangling wet hair.','piece',10,40
  UNION ALL SELECT 'Round Brush Medium',299.00,18.00,'SEED50-048','Hair Styling','Medium ceramic round brush for blow drying.','piece',5,18
  UNION ALL SELECT 'Sectioning Clips 6 Pack',159.00,18.00,'SEED50-049','Hair Styling','Professional sectioning clips, 6 pieces.','pack',8,30
  UNION ALL SELECT 'Disposable Shower Cap 50 Pack',199.00,18.00,'SEED50-050','Salon Supplies','Single use shower caps, 50 pieces.','pack',8,34
) AS seed
WHERE NOT EXISTS (
  SELECT 1 FROM pos_catalog existing WHERE existing.item_code=seed.item_code
);

COMMIT;
