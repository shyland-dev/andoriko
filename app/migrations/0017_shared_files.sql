CREATE TABLE `shared_files` (
	`id` text PRIMARY KEY NOT NULL,
	`draft_id` text NOT NULL,
	`file_name` text NOT NULL,
	`content_type` text NOT NULL,
	`size` integer NOT NULL,
	`expires_at` integer
);
--> statement-breakpoint
CREATE INDEX `shared_files_draft_idx` ON `shared_files` (`draft_id`);--> statement-breakpoint
CREATE INDEX `shared_files_expiry_idx` ON `shared_files` (`expires_at`);