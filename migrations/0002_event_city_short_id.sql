ALTER TABLE `events` ADD `city` text;--> statement-breakpoint
CREATE INDEX `events_city_starts_idx` ON `events` (`city`,`starts_at`);--> statement-breakpoint
-- Hand-written: Drizzle cannot express functional indexes. Public event URLs end in the first
-- eight characters of the id, so those characters must identify exactly one event.
CREATE UNIQUE INDEX `events_short_id_idx` ON `events` (substr(`id`, 1, 8));
