-- Adds 250 more sample product-size entries (codes SEED300-051 through SEED300-300).
-- Run after seed_50_products_inventory.sql. Existing item codes are skipped.
USE crm_db;

START TRANSACTION;

INSERT INTO pos_catalog
  (name,kind,price,gst_percent,commission_percent,item_code,category,description,unit,minimum_stock,stock,active)
SELECT
  CONCAT(family.product_name,' ',size_variant.size_value,' ',family.unit),
  'product',
  ROUND(family.base_price*size_variant.price_factor,2),
  18.00,
  0.00,
  CONCAT('SEED300-',LPAD(50+((family.family_no-1)*5)+size_variant.variant_no,3,'0')),
  family.category,
  CONCAT(family.description,' ',size_variant.size_value,' ',family.unit,'.'),
  family.unit,
  5+MOD(family.family_no+size_variant.variant_no,6),
  25+MOD(family.family_no*7+size_variant.variant_no*11,45),
  TRUE
FROM (
  SELECT 1 AS family_no,'Nourish Moisture Shampoo' AS product_name,'Hair Care' AS category,'ml' AS unit,229.00 AS base_price,'Moisture shampoo for salon and retail use.' AS description
  UNION ALL SELECT 2,'Nourish Color Care Shampoo','Hair Care','ml',259.00,'Color care shampoo for treated hair.'
  UNION ALL SELECT 3,'Nourish Scalp Balance Shampoo','Hair Care','ml',249.00,'Daily scalp balance shampoo.'
  UNION ALL SELECT 4,'Nourish Curl Definition Shampoo','Hair Care','ml',279.00,'Curl definition cleansing shampoo.'
  UNION ALL SELECT 5,'Nourish Smooth Finish Shampoo','Hair Care','ml',269.00,'Smooth finish shampoo for frizz control.'
  UNION ALL SELECT 6,'Silk Touch Conditioner','Hair Care','ml',299.00,'Softening conditioner for everyday use.'
  UNION ALL SELECT 7,'Color Lock Conditioner','Hair Care','ml',329.00,'Color lock conditioner for treated hair.'
  UNION ALL SELECT 8,'Curl Care Conditioner','Hair Care','ml',319.00,'Moisture conditioner for curly hair.'
  UNION ALL SELECT 9,'Volume Boost Conditioner','Hair Care','ml',309.00,'Lightweight volume boost conditioner.'
  UNION ALL SELECT 10,'Intense Repair Hair Mask','Hair Care','g',399.00,'Intense repair mask for dry hair.'
  UNION ALL SELECT 11,'Avocado Nourish Hair Mask','Hair Care','g',429.00,'Avocado nourishment mask for hair.'
  UNION ALL SELECT 12,'Protein Strength Hair Mask','Hair Care','g',449.00,'Protein strength treatment mask.'
  UNION ALL SELECT 13,'Coconut Nourishing Hair Oil','Hair Care','ml',179.00,'Coconut nourishing oil for hair.'
  UNION ALL SELECT 14,'Rosemary Scalp Hair Oil','Hair Care','ml',229.00,'Rosemary scalp care oil.'
  UNION ALL SELECT 15,'Argan Shine Hair Serum','Hair Care','ml',349.00,'Argan shine serum for smooth styling.'
  UNION ALL SELECT 16,'Daily Gentle Face Wash','Skin Care','ml',199.00,'Gentle facial wash for daily use.'
  UNION ALL SELECT 17,'Oil Control Face Wash','Skin Care','ml',219.00,'Oil control facial cleanser.'
  UNION ALL SELECT 18,'Hydrating Face Wash','Skin Care','ml',229.00,'Hydrating facial cleanser for dry skin.'
  UNION ALL SELECT 19,'Brightening Face Cleanser','Skin Care','ml',249.00,'Brightening cleanser for everyday use.'
  UNION ALL SELECT 20,'Aloe Cooling Face Gel','Skin Care','g',199.00,'Cooling aloe face gel.'
  UNION ALL SELECT 21,'Daily Hydration Moisturizer','Skin Care','ml',279.00,'Daily hydration face moisturizer.'
  UNION ALL SELECT 22,'Oil Free Face Moisturizer','Skin Care','ml',299.00,'Light oil free facial moisturizer.'
  UNION ALL SELECT 23,'Sensitive Skin Moisturizer','Skin Care','ml',319.00,'Gentle moisturizer for sensitive skin.'
  UNION ALL SELECT 24,'Vitamin E Body Lotion','Skin Care','ml',249.00,'Vitamin E moisturizing body lotion.'
  UNION ALL SELECT 25,'Shea Butter Body Lotion','Skin Care','ml',279.00,'Shea butter body lotion.'
  UNION ALL SELECT 26,'Daily SPF Sunscreen Lotion','Skin Care','ml',399.00,'Daily broad spectrum sunscreen lotion.'
  UNION ALL SELECT 27,'Matte Finish Sunscreen Gel','Skin Care','g',429.00,'Matte finish sunscreen gel.'
  UNION ALL SELECT 28,'Rose Water Facial Toner','Skin Care','ml',169.00,'Refreshing rose water facial toner.'
  UNION ALL SELECT 29,'Cucumber Facial Toner','Skin Care','ml',179.00,'Cooling cucumber facial toner.'
  UNION ALL SELECT 30,'Vitamin C Face Serum','Skin Care','ml',499.00,'Vitamin C face serum for daily care.'
  UNION ALL SELECT 31,'Hyaluronic Face Serum','Skin Care','ml',529.00,'Hyaluronic hydration face serum.'
  UNION ALL SELECT 32,'Niacinamide Face Serum','Skin Care','ml',499.00,'Niacinamide face serum.'
  UNION ALL SELECT 33,'Under Eye Cooling Gel','Skin Care','g',249.00,'Cooling gel for under eye care.'
  UNION ALL SELECT 34,'Charcoal Face Mask','Skin Care','g',279.00,'Charcoal facial mask.'
  UNION ALL SELECT 35,'Clay Purifying Face Mask','Skin Care','g',289.00,'Purifying clay facial mask.'
  UNION ALL SELECT 36,'Honey Cream Wax','Waxing','g',299.00,'Honey cream wax for salon use.'
  UNION ALL SELECT 37,'Chocolate Cream Wax','Waxing','g',329.00,'Chocolate cream wax for salon use.'
  UNION ALL SELECT 38,'Aloe Cream Wax','Waxing','g',319.00,'Aloe cream wax for salon use.'
  UNION ALL SELECT 39,'Sensitive Skin Cream Wax','Waxing','g',349.00,'Cream wax for sensitive skin.'
  UNION ALL SELECT 40,'Pre Wax Cleansing Lotion','Waxing','ml',199.00,'Cleansing lotion for pre wax preparation.'
  UNION ALL SELECT 41,'Post Wax Soothing Lotion','Waxing','ml',229.00,'Soothing lotion for post wax care.'
  UNION ALL SELECT 42,'After Wax Aloe Gel','Waxing','g',219.00,'Aloe gel for after wax skin care.'
  UNION ALL SELECT 43,'Makeup Remover Micellar Water','Skin Care','ml',249.00,'Micellar water makeup remover.'
  UNION ALL SELECT 44,'Gentle Cleansing Milk','Skin Care','ml',239.00,'Gentle cleansing milk for facial care.'
  UNION ALL SELECT 45,'Rose Facial Massage Cream','Skin Care','g',329.00,'Rose facial massage cream.'
  UNION ALL SELECT 46,'Vitamin E Facial Massage Cream','Skin Care','g',349.00,'Vitamin E facial massage cream.'
  UNION ALL SELECT 47,'Foot Repair Cream','Skin Care','g',259.00,'Moisturizing foot repair cream.'
  UNION ALL SELECT 48,'Hand Care Cream','Skin Care','g',189.00,'Moisturizing hand care cream.'
  UNION ALL SELECT 49,'Cuticle Conditioning Oil','Nail Care','ml',159.00,'Conditioning oil for nail cuticles.'
  UNION ALL SELECT 50,'Nail Polish Remover Solution','Nail Care','ml',89.00,'Nail polish remover solution.'
) AS family
CROSS JOIN (
  SELECT 1 AS variant_no,50 AS size_value,0.65 AS price_factor
  UNION ALL SELECT 2,100,0.85
  UNION ALL SELECT 3,200,1.00
  UNION ALL SELECT 4,500,1.85
  UNION ALL SELECT 5,1000,3.20
) AS size_variant
WHERE NOT EXISTS (
  SELECT 1 FROM pos_catalog existing
  WHERE existing.item_code=CONCAT('SEED300-',LPAD(50+((family.family_no-1)*5)+size_variant.variant_no,3,'0'))
);

COMMIT;
