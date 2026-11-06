CREATE TABLE "email_messages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"idempotency_key" text NOT NULL CONSTRAINT "email_messages_idempotency_key_key" UNIQUE,
	"template_key" text NOT NULL,
	"template_content_hash" text NOT NULL,
	"locale" text NOT NULL,
	"user_id" uuid,
	"recipient" text NOT NULL,
	"status" text NOT NULL,
	"failure_kind" text,
	"failure_code" text,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"provider_message_id" text,
	"commit_hash" text NOT NULL,
	"request_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "email_messages_idempotency_key_check" CHECK (coalesce(length("idempotency_key") <= 256, false)),
	CONSTRAINT "email_messages_locale_check" CHECK (coalesce("locale" in ('en', 'zh-CN'), false)),
	CONSTRAINT "email_messages_status_check" CHECK (coalesce("status" in ('sending', 'sent', 'failed'), false)),
	CONSTRAINT "email_messages_failure_kind_check" CHECK (coalesce("failure_kind" is null or "failure_kind" in ('transient', 'rate-limited', 'quota', 'rejected'), false))
);
--> statement-breakpoint
CREATE TABLE "email_template_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"template_key" text NOT NULL,
	"content_hash" text NOT NULL CONSTRAINT "email_template_versions_content_hash_key" UNIQUE,
	"hash_format" smallint NOT NULL,
	"content" jsonb NOT NULL,
	"variables" jsonb NOT NULL,
	"commit_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_template_versions_template_key_check" CHECK (coalesce("template_key" ~ '^[a-z0-9]+(-[a-z0-9]+)*\.[a-z0-9]+(-[a-z0-9]+)*$' and length("template_key") <= 64, false)),
	CONSTRAINT "email_template_versions_content_hash_check" CHECK (coalesce("content_hash" ~ '^[0-9a-f]{64}$', false)),
	CONSTRAINT "email_template_versions_content_check" CHECK (coalesce(
        jsonb_typeof("content") = 'object'
        and jsonb_typeof("content"->'en') = 'object'
        and jsonb_typeof("content"->'zh-CN') = 'object'
        and jsonb_typeof("content"#>'{en,subject}') = 'string'
        and jsonb_typeof("content"#>'{en,html}') = 'string'
        and jsonb_typeof("content"#>'{en,text}') = 'string'
        and jsonb_typeof("content"#>'{zh-CN,subject}') = 'string'
        and jsonb_typeof("content"#>'{zh-CN,html}') = 'string'
        and jsonb_typeof("content"#>'{zh-CN,text}') = 'string'
        and length("content"#>>'{en,subject}') > 0
        and length("content"#>>'{en,html}') > 0
        and length("content"#>>'{en,text}') > 0
        and length("content"#>>'{zh-CN,subject}') > 0
        and length("content"#>>'{zh-CN,html}') > 0
        and length("content"#>>'{zh-CN,text}') > 0
        and octet_length("content"::text) <= 1048576,
        false
      )),
	CONSTRAINT "email_template_versions_variables_check" CHECK (coalesce(jsonb_typeof("variables") = 'object', false)),
	CONSTRAINT "email_template_versions_commit_hash_check" CHECK (coalesce("commit_hash" is null or "commit_hash" ~ '^[0-9a-f]{40}$', false))
);
--> statement-breakpoint
CREATE INDEX "email_messages_user_id_template_key_created_at_idx" ON "email_messages" ("user_id","template_key","created_at" DESC);--> statement-breakpoint
CREATE INDEX "email_messages_template_content_hash_status_idx" ON "email_messages" ("template_content_hash","status");--> statement-breakpoint
CREATE INDEX "email_template_versions_template_key_created_at_id_idx" ON "email_template_versions" ("template_key","created_at" DESC,"id" DESC);--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_template_content_hash_fkey" FOREIGN KEY ("template_content_hash") REFERENCES "email_template_versions"("content_hash") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL;