-- CHECK accepts SQL NULL, so invalid maps and bounds must return false.
CREATE FUNCTION localized_text_is_valid(translations jsonb, min_length integer, max_length integer) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN jsonb_typeof(translations) = 'object'
    AND min_length >= 1 AND max_length >= min_length THEN
    translations ? 'en' AND NOT EXISTS (
      SELECT 1 FROM jsonb_each(translations) AS translated(locale, value)
      WHERE jsonb_typeof(value) <> 'string'
         OR char_length(value #>> '{}') NOT BETWEEN min_length AND max_length
         OR (value #>> '{}') <> btrim(value #>> '{}')
    ) ELSE false END;
$$;
--> statement-breakpoint
CREATE TABLE "role_permissions" (
	"role_id" uuid,
	"permission" text,
	CONSTRAINT "role_permissions_pkey" PRIMARY KEY("role_id","permission"),
	CONSTRAINT "role_permissions_permission_check" CHECK ("permission" ~ '^[a-z][a-zA-Z]*\.[a-z][a-zA-Z]*$')
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"key" text NOT NULL CONSTRAINT "roles_key_key" UNIQUE,
	"name" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "roles_key_check" CHECK ("key" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length("key") between 2 and 64),
	CONSTRAINT "roles_name_check" CHECK (localized_text_is_valid("name", 1, 64))
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"user_id" uuid,
	"role_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_roles_pkey" PRIMARY KEY("user_id","role_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "roles_name_en_key" ON "roles" (lower("name"->>'en'));--> statement-breakpoint
CREATE UNIQUE INDEX "roles_name_zh_key" ON "roles" (lower("name"->>'zh-CN'));--> statement-breakpoint
CREATE INDEX "user_roles_role_id_idx" ON "user_roles" ("role_id");--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE;
