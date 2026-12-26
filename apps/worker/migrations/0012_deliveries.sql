ALTER TABLE `message_recipients` ADD `delivery_status` text;--> statement-breakpoint
ALTER TABLE `message_recipients` ADD `delivery_detail` text;--> statement-breakpoint
ALTER TABLE `outbox` ADD `provider_id` text;--> statement-breakpoint
CREATE INDEX `outbox_provider_idx` ON `outbox` (`provider_id`);