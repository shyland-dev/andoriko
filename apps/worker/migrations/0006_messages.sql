CREATE TABLE `attachments` (
	`message_id` text NOT NULL,
	`position` integer NOT NULL,
	`file_name` text NOT NULL,
	`content_type` text NOT NULL,
	`content_id` text,
	`is_inline` integer DEFAULT false NOT NULL,
	`size` integer NOT NULL,
	PRIMARY KEY(`message_id`, `position`),
	FOREIGN KEY (`message_id`) REFERENCES `messages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `message_recipients` (
	`message_id` text NOT NULL,
	`position` integer NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`address` text NOT NULL,
	PRIMARY KEY(`message_id`, `position`),
	FOREIGN KEY (`message_id`) REFERENCES `messages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `message_references` (
	`message_id` text NOT NULL,
	`mailbox_id` text NOT NULL,
	`rfc_id` text NOT NULL,
	PRIMARY KEY(`message_id`, `rfc_id`),
	FOREIGN KEY (`message_id`) REFERENCES `messages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `message_references_rfc_id_idx` ON `message_references` (`mailbox_id`,`rfc_id`);--> statement-breakpoint
CREATE TABLE `messages` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`id` text NOT NULL,
	`mailbox_id` text NOT NULL,
	`thread_id` text NOT NULL,
	`folder` text NOT NULL,
	`rfc_id` text,
	`fingerprint` text NOT NULL,
	`from_name` text NOT NULL,
	`from_address` text NOT NULL,
	`subject` text NOT NULL,
	`snippet` text NOT NULL,
	`text` text NOT NULL,
	`size` integer NOT NULL,
	`sent_at` integer,
	`received_at` integer NOT NULL,
	`has_html` integer DEFAULT false NOT NULL,
	`is_truncated` integer DEFAULT false NOT NULL,
	`is_unreadable` integer DEFAULT false NOT NULL,
	`is_read` integer DEFAULT false NOT NULL,
	`is_starred` integer DEFAULT false NOT NULL,
	`spf` text DEFAULT 'none' NOT NULL,
	`dkim` text DEFAULT 'none' NOT NULL,
	`dmarc` text DEFAULT 'none' NOT NULL,
	FOREIGN KEY (`mailbox_id`) REFERENCES `mailboxes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `messages_id_unique` ON `messages` (`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `messages_fingerprint_unique` ON `messages` (`fingerprint`);--> statement-breakpoint
CREATE INDEX `messages_folder_idx` ON `messages` (`mailbox_id`,`folder`,`received_at`);--> statement-breakpoint
CREATE INDEX `messages_thread_idx` ON `messages` (`mailbox_id`,`thread_id`,`received_at`);--> statement-breakpoint
CREATE INDEX `messages_rfc_id_idx` ON `messages` (`mailbox_id`,`rfc_id`);