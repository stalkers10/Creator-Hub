CREATE TYPE "public"."account_role" AS ENUM('subscriber', 'creator', 'admin');--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "role" "account_role" DEFAULT 'subscriber' NOT NULL;--> statement-breakpoint
UPDATE "users" SET "role" = CASE
  WHEN "is_admin" THEN 'admin'::"account_role"
  WHEN EXISTS (SELECT 1 FROM "creator_profiles" WHERE "creator_profiles"."user_id" = "users"."id") THEN 'creator'::"account_role"
  ELSE 'subscriber'::"account_role"
END;
