-- Race-condition guards (2026-12-24 audit): exactly one default address per
-- user, enforced by the database rather than read-then-write checks.
-- Collapse any pre-existing duplicate defaults first, keeping the most
-- recently updated row per user.
UPDATE `store_address`
SET `is_default` = 0
WHERE `is_default` = 1
  AND EXISTS (
    SELECT 1 FROM `store_address` AS keeper
    WHERE keeper.`user_id` = `store_address`.`user_id`
      AND keeper.`is_default` = 1
      AND (
        keeper.`updated_at` > `store_address`.`updated_at`
        OR (keeper.`updated_at` = `store_address`.`updated_at` AND keeper.`id` > `store_address`.`id`)
      )
  );--> statement-breakpoint
CREATE UNIQUE INDEX `store_address_user_default_unique`
  ON `store_address` (`user_id`)
  WHERE `store_address`.`is_default` = 1;--> statement-breakpoint
CREATE TRIGGER `trg_address_limit`
BEFORE INSERT ON `store_address`
WHEN (SELECT count(*) FROM `store_address` WHERE `user_id` = NEW.`user_id`) >= 10
BEGIN
  SELECT RAISE(ABORT, 'ADDRESS_LIMIT_REACHED');
END;
