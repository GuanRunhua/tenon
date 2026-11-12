CREATE TABLE "email_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"email_message_id" uuid NOT NULL,
	"provider_event_id" text NOT NULL CONSTRAINT "email_events_provider_event_id_key" UNIQUE,
	"type" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"reason_type" text,
	"reason_sub_type" text,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_events_provider_event_id_check" CHECK (coalesce(length("provider_event_id") <= 256, false)),
	CONSTRAINT "email_events_type_check" CHECK (coalesce("type" in ('sent', 'delivered', 'delivery-delayed', 'bounced', 'complained', 'delivery-failed', 'suppressed'), false)),
	CONSTRAINT "email_events_reason_type_check" CHECK (coalesce("reason_type" is null or length("reason_type") <= 64, false)),
	CONSTRAINT "email_events_reason_sub_type_check" CHECK (coalesce("reason_sub_type" is null or length("reason_sub_type") <= 64, false)),
	CONSTRAINT "email_events_reason_check" CHECK (coalesce("reason" is null or length("reason") <= 1000, false))
);
--> statement-breakpoint
CREATE INDEX "email_events_email_message_id_occurred_at_id_idx" ON "email_events" ("email_message_id","occurred_at" DESC,"id" DESC);--> statement-breakpoint
CREATE INDEX "email_messages_created_at_id_idx" ON "email_messages" ("created_at" DESC,"id" DESC);--> statement-breakpoint
CREATE INDEX "email_messages_provider_message_id_idx" ON "email_messages" ("provider_message_id");--> statement-breakpoint
ALTER TABLE "email_events" ADD CONSTRAINT "email_events_email_message_id_fkey" FOREIGN KEY ("email_message_id") REFERENCES "email_messages"("id") ON DELETE CASCADE;