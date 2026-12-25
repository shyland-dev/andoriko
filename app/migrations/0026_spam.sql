CREATE TABLE `spam_lessons` (
	`message_id` text PRIMARY KEY NOT NULL,
	`mailbox_id` text NOT NULL,
	`verdict` text NOT NULL,
	`sender` text NOT NULL,
	`words` text NOT NULL,
	`taught_at` integer NOT NULL,
	FOREIGN KEY (`mailbox_id`) REFERENCES `mailboxes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `spam_lessons_verdict_idx` ON `spam_lessons` (`mailbox_id`,`verdict`,`taught_at`);--> statement-breakpoint
CREATE INDEX `spam_lessons_sender_idx` ON `spam_lessons` (`mailbox_id`,`sender`);--> statement-breakpoint
ALTER TABLE `mailboxes` ADD `spam_level` text DEFAULT 'normal' NOT NULL;--> statement-breakpoint
ALTER TABLE `messages` ADD `spam_reasons` text;--> statement-breakpoint
CREATE INDEX `message_recipients_address_idx` ON `message_recipients` (`address`);