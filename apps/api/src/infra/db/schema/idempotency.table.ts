import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  jsonb,
  pgTableCreator,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth.table.ts";

const pgTable = pgTableCreator((name) => name, "snake_case");

export const idempotencyRecords = pgTable(
  "idempotency_records",
  {
    actorId: uuid().notNull(),
    procedure: text().notNull(),
    key: uuid().notNull(),
    fingerprint: text().notNull(),
    response: jsonb(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.actorId, table.procedure, table.key] }),
    foreignKey({
      name: "idempotency_records_actor_id_fkey",
      columns: [table.actorId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
    check("idempotency_records_fingerprint_check", sql`${table.fingerprint} ~ '^[0-9a-f]{64}$'`),
  ],
);
