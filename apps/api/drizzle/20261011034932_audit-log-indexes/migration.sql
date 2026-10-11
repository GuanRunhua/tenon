CREATE INDEX "audit_logs_occurred_at_id_idx" ON "audit_logs" ("occurred_at" DESC,"id" DESC);--> statement-breakpoint
CREATE INDEX "audit_logs_target_id_occurred_at_idx" ON "audit_logs" ("target_id","occurred_at" DESC);--> statement-breakpoint
CREATE INDEX "audit_logs_actor_id_idx" ON "audit_logs" ("actor_id");