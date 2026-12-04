import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  jsonb,
  pgTableCreator,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth.table.ts";

const pgTable = pgTableCreator((name) => name, "snake_case");

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    occurredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    actorId: uuid(),
    action: text().notNull(),
    targetType: text().notNull(),
    targetId: uuid(),
    outcome: text({ enum: ["success", "failure"] }).notNull(),
    errorCode: text(),
    requestId: text().notNull(),
    ipAddress: text(),
    userAgent: text(),
    details: jsonb().notNull().default({}),
  },
  (table) => [
    foreignKey({
      name: "audit_logs_actor_id_fkey",
      columns: [table.actorId],
      foreignColumns: [users.id],
    }).onDelete("restrict"),
    check("audit_logs_outcome_check", sql`${table.outcome} in ('success', 'failure')`),
    check(
      "audit_logs_outcome_error_code_check",
      sql`(${table.outcome} = 'success') = (${table.errorCode} is null)`,
    ),
    // The list's default newest-first cursor order, one object's history and the actor relation.
    // Drizzle Kit emits NULLS LAST for a bare desc(), which default `ORDER BY ... DESC` (NULLS
    // FIRST) cannot scan in order; nullsFirst() emits PostgreSQL's plain DESC.
    index("audit_logs_occurred_at_id_idx").on(
      table.occurredAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
    index("audit_logs_target_id_occurred_at_idx").on(
      table.targetId,
      table.occurredAt.desc().nullsFirst(),
    ),
    index("audit_logs_actor_id_idx").on(table.actorId),
    // Containment (`@>`) on member IDs and role keys, for membership records seen from the other side.
    index("audit_logs_details_idx").using("gin", table.details.op("jsonb_path_ops")),
  ],
);
