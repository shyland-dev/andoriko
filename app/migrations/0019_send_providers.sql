CREATE TABLE `send_providers` (
	`domain` text PRIMARY KEY NOT NULL,
	`settings` text NOT NULL,
	`credential` text NOT NULL,
	`changed_at` integer NOT NULL
);
