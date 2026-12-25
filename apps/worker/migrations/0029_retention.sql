CREATE TABLE `removed_files` (
	`key` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
ALTER TABLE `mailboxes` ADD `trash_days` integer;--> statement-breakpoint
ALTER TABLE `mailboxes` ADD `spam_days` integer;--> statement-breakpoint
ALTER TABLE `messages` ADD `moved_at` integer;--> statement-breakpoint
CREATE INDEX `messages_moved_idx` ON `messages` (`mailbox_id`,`folder`,`moved_at`) WHERE moved_at IS NOT NULL;--> statement-breakpoint
UPDATE `messages` SET `moved_at` = unixepoch() * 1000 WHERE `folder` IN ('spam', 'trash');
--> statement-breakpoint
CREATE TRIGGER `messages_after_move` AFTER UPDATE OF `folder` ON `messages` WHEN new.`folder` <> old.`folder` BEGIN
	UPDATE `messages` SET `moved_at` = unixepoch() * 1000 WHERE `seq` = new.`seq`;
END;
--> statement-breakpoint
CREATE TRIGGER `messages_after_arrive` AFTER INSERT ON `messages` WHEN new.`folder` IN ('spam', 'trash') AND new.`moved_at` IS NULL BEGIN
	UPDATE `messages` SET `moved_at` = unixepoch() * 1000 WHERE `seq` = new.`seq`;
END;
