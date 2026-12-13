ALTER TABLE `user` ADD `avatar_seed` text;
--> statement-breakpoint
-- Existing accounts get a random seed too, so everyone has a stable generated avatar.
UPDATE `user` SET `avatar_seed` = lower(hex(randomblob(8))) WHERE `avatar_seed` IS NULL;
