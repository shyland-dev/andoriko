CREATE INDEX `messages_received_idx` ON `messages` (`mailbox_id`,`received_at`);--> statement-breakpoint
CREATE INDEX `messages_starred_idx` ON `messages` (`mailbox_id`,`received_at`) WHERE is_starred = 1;--> statement-breakpoint
CREATE INDEX `messages_unread_idx` ON `messages` (`mailbox_id`,`folder`) WHERE is_read = 0;