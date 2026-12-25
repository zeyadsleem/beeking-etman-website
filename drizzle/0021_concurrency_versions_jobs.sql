-- Extended concurrency audit (2026-12-25): optimistic-concurrency versions
-- for product/category aggregates and the background-job lease table.
-- Additive with defaults: the previous build keeps working against this
-- schema during rollout.
ALTER TABLE `store_product` ADD COLUMN `version` integer NOT NULL DEFAULT 1;--> statement-breakpoint
ALTER TABLE `store_category` ADD COLUMN `version` integer NOT NULL DEFAULT 1;--> statement-breakpoint
CREATE TABLE `store_job_lease` (
  `name` text PRIMARY KEY NOT NULL,
  `locked_until` integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
-- Delete-vs-create guards enforced by the database, not read-then-write:
-- an order item can never reference a deleted product/variant, and a
-- referenced product/variant/category can never be deleted under a
-- concurrent create.
CREATE TRIGGER `trg_order_item_product_exists`
BEFORE INSERT ON `store_order_item`
WHEN NOT EXISTS (SELECT 1 FROM `store_product` WHERE `id` = NEW.`product_id`)
  OR (NEW.`variant_id` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `store_product_variant` WHERE `id` = NEW.`variant_id`))
BEGIN
  SELECT RAISE(ABORT, 'ORDER_ITEM_PRODUCT_MISSING');
END;--> statement-breakpoint
CREATE TRIGGER `trg_product_delete_referenced`
BEFORE DELETE ON `store_product`
WHEN EXISTS (SELECT 1 FROM `store_order_item` WHERE `product_id` = OLD.`id`)
BEGIN
  SELECT RAISE(ABORT, 'PRODUCT_REFERENCED_BY_ORDERS');
END;--> statement-breakpoint
CREATE TRIGGER `trg_variant_delete_referenced`
BEFORE DELETE ON `store_product_variant`
WHEN EXISTS (SELECT 1 FROM `store_order_item` WHERE `variant_id` = OLD.`id`)
BEGIN
  SELECT RAISE(ABORT, 'VARIANT_REFERENCED_BY_ORDERS');
END;--> statement-breakpoint
CREATE TRIGGER `trg_category_delete_has_products`
BEFORE DELETE ON `store_category`
WHEN EXISTS (SELECT 1 FROM `store_product` WHERE `category_id` = OLD.`id`)
BEGIN
  SELECT RAISE(ABORT, 'CATEGORY_HAS_PRODUCTS');
END;
