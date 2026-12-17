ALTER TABLE "subscriptions" ADD COLUMN "plan_description" text;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "plan_benefits" jsonb;
--> statement-breakpoint
UPDATE "subscriptions" AS s SET "plan_description" = p."description", "plan_benefits" = p."benefits" FROM "subscription_plans" AS p WHERE s."plan_id" = p."id";
