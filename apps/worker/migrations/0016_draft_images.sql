CREATE TABLE `__new_draft_attachments` (
	`id` text NOT NULL,
	`draft_id` text NOT NULL,
	`file_name` text NOT NULL,
	`content_type` text NOT NULL,
	`size` integer NOT NULL,
	`is_inline` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`draft_id`, `id`),
	FOREIGN KEY (`draft_id`) REFERENCES `drafts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_draft_attachments`("id", "draft_id", "file_name", "content_type", "size", "is_inline") SELECT "id", "draft_id", "file_name", "content_type", "size", 0 FROM `draft_attachments`;--> statement-breakpoint
DROP TABLE `draft_attachments`;--> statement-breakpoint
ALTER TABLE `__new_draft_attachments` RENAME TO `draft_attachments`;