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
	"name_en" text NOT NULL,
	"name_zh" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "roles_key_check" CHECK ("key" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length("key") between 2 and 64),
	CONSTRAINT "roles_name_en_check" CHECK (char_length("name_en") between 1 and 64 and "name_en" = btrim("name_en")),
	CONSTRAINT "roles_name_zh_check" CHECK ("name_zh" is null or (char_length("name_zh") between 1 and 64 and "name_zh" = btrim("name_zh")))
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"user_id" uuid,
	"role_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_roles_pkey" PRIMARY KEY("user_id","role_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "roles_name_en_key" ON "roles" (lower("name_en"));--> statement-breakpoint
CREATE UNIQUE INDEX "roles_name_zh_key" ON "roles" (lower(coalesce("name_zh", "name_en")));--> statement-breakpoint
CREATE INDEX "user_roles_role_id_idx" ON "user_roles" ("role_id");--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE;