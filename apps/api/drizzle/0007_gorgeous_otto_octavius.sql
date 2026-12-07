CREATE TYPE "public"."creator_approval_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."billing_interval" AS ENUM('monthly', 'yearly');--> statement-breakpoint
CREATE TYPE "public"."plan_currency" AS ENUM('XAF', 'USD');--> statement-breakpoint
ALTER TABLE "creator_profiles" ADD COLUMN "approval_status" "creator_approval_status" DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "price" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "currency" "plan_currency" DEFAULT 'XAF' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "billing_interval" "billing_interval" DEFAULT 'monthly' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "benefits" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "creator_id" uuid;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "plan_name" text;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "plan_price" integer;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "plan_currency" "plan_currency";--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "plan_billing_interval" "billing_interval";--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "cancel_at_period_end" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_creator_id_creator_profiles_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creator_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
UPDATE "subscription_plans" SET "price" = GREATEST("price_xaf", 1), "billing_interval" = CASE WHEN "duration_days" >= 360 THEN 'yearly'::"billing_interval" ELSE 'monthly'::"billing_interval" END;--> statement-breakpoint
UPDATE "subscriptions" AS s SET "creator_id" = p."creator_id", "plan_name" = p."name", "plan_price" = p."price", "plan_currency" = p."currency", "plan_billing_interval" = p."billing_interval" FROM "subscription_plans" AS p WHERE s."plan_id" = p."id";--> statement-breakpoint
CREATE INDEX "subscription_plans_creator_active_idx" ON "subscription_plans" USING btree ("creator_id","is_active");--> statement-breakpoint
CREATE INDEX "subscriptions_user_created_idx" ON "subscriptions" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "subscriptions_creator_status_idx" ON "subscriptions" USING btree ("creator_id","status");--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD CONSTRAINT "subscription_plans_price_positive_check" CHECK ("subscription_plans"."price" > 0);
