CREATE TABLE `blocked_senders` (
	`mailbox_id` text NOT NULL,
	`sender` text NOT NULL,
	PRIMARY KEY(`mailbox_id`, `sender`),
	FOREIGN KEY (`mailbox_id`) REFERENCES `mailboxes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `filters` (
	`id` text PRIMARY KEY NOT NULL,
	`mailbox_id` text NOT NULL,
	`conditions` text NOT NULL,
	`actions` text NOT NULL,
	FOREIGN KEY (`mailbox_id`) REFERENCES `mailboxes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `filters_mailbox_idx` ON `filters` (`mailbox_id`);