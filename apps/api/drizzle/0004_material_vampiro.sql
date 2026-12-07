ALTER TABLE "creator_profiles" ADD COLUMN "cover_image" text;--> statement-breakpoint
ALTER TABLE "creator_profiles" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "creator_profiles" ADD COLUMN "social_links" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "username" text;--> statement-breakpoint
CREATE INDEX "creator_profiles_category_idx" ON "creator_profiles" USING btree ("category");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_username_unique" UNIQUE("username");