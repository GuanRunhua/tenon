import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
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
    actorId: uuid().notNull(),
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
  ],
);
