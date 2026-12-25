ALTER TABLE `drafts` ADD `has_signature` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `mailbox_members` ADD `signature` text DEFAULT '[]' NOT NULL;