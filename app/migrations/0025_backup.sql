CREATE TABLE `backup_files` (
	`key` text PRIMARY KEY NOT NULL,
	`etag` text NOT NULL,
	`size` integer NOT NULL,
	`backup_id` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `backup_files_backup_id_idx` ON `backup_files` (`backup_id`,`key`);--> statement-breakpoint
CREATE TABLE `backup_parts` (
	`backup_id` text NOT NULL,
	`name` text NOT NULL,
	`rows` integer NOT NULL,
	`size` integer NOT NULL,
	`sha256` text NOT NULL,
	PRIMARY KEY(`backup_id`, `name`),
	FOREIGN KEY (`backup_id`) REFERENCES `backups`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `backups` (
	`id` text PRIMARY KEY NOT NULL,
	`trigger` text NOT NULL,
	`status` text NOT NULL,
	`phase` text NOT NULL,
	`position` text DEFAULT '' NOT NULL,
	`step` integer DEFAULT 0 NOT NULL,
	`started_at` integer NOT NULL,
	`changed_at` integer NOT NULL,
	`finished_at` integer,
	`failure` text,
	`damaged` integer DEFAULT 0 NOT NULL,
	`messages` integer DEFAULT 0 NOT NULL,
	`files` integer DEFAULT 0 NOT NULL,
	`bytes` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `backups_started_at_idx` ON `backups` (`started_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `backups_running_idx` ON `backups` (`status`) WHERE status = 'running';