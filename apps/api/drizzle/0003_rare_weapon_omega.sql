CREATE TABLE "user_preferences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"push_notifications" boolean DEFAULT true NOT NULL,
	"email_updates" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_preferences_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "bio" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "profile_picture" text;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
UPDATE "users" AS u
SET "bio" = COALESCE(u."bio", cp."bio"), "profile_picture" = COALESCE(u."profile_picture", cp."profile_picture")
FROM "creator_profiles" AS cp
WHERE cp."user_id" = u."id"
	AND (u."bio" IS NULL OR u."profile_picture" IS NULL)
	AND (cp."bio" IS NOT NULL OR cp."profile_picture" IS NOT NULL);
