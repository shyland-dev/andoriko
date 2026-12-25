ALTER TABLE `drafts` ADD `body` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `drafts` ADD `message_id` text REFERENCES messages(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `drafts_message_idx` ON `drafts` (`message_id`);