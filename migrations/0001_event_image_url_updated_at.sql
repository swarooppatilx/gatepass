ALTER TABLE `events` ADD `image_url` text;--> statement-breakpoint
ALTER TABLE `events` ADD `updated_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `events` SET `updated_at` = `created_at` WHERE `updated_at` = 0;
