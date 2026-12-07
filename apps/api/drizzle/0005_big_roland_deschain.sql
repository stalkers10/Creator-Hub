ALTER TABLE "media_assets" ADD COLUMN "format" text;--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "file_size_bytes" integer;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "is_premium" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "creator_id" uuid;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD CONSTRAINT "subscription_plans_creator_id_creator_profiles_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creator_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "posts_creator_created_at_idx" ON "posts" USING btree ("creator_id","created_at","id");--> statement-breakpoint
CREATE INDEX "subscription_plans_creator_idx" ON "subscription_plans" USING btree ("creator_id");