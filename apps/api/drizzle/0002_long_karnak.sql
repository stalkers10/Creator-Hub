-- Older checkouts ran 0001_add_password_reset_tokens before account roles.
-- Reuse that table and keep the newest reset request for each user.
CREATE TABLE IF NOT EXISTS "password_reset_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "password_reset_tokens_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "password_reset_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
DO $legacy$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='password_reset_tokens'::regclass AND conname='password_reset_tokens_user_id_users_id_fk') THEN
    ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='password_reset_tokens'::regclass AND conname='password_reset_tokens_user_id_unique') THEN
    DELETE FROM password_reset_tokens AS older USING password_reset_tokens AS newer
    WHERE older.user_id=newer.user_id AND (older.created_at,older.id)<(newer.created_at,newer.id);
    ALTER TABLE password_reset_tokens ADD CONSTRAINT password_reset_tokens_user_id_unique UNIQUE(user_id);
  END IF;
END $legacy$;
