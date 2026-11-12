import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTableCreator,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { LocalizedText } from "@tenon/contracts/schemas";

import { users } from "./auth.table.ts";
const pgTable = pgTableCreator((name) => name, "snake_case");
export const roles = pgTable(
  "roles",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    key: text().notNull().unique("roles_key_key"),
    name: jsonb().$type<LocalizedText>().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => sql`now()`),
    deletedAt: timestamp({ withTimezone: true }),
    version: integer().notNull().default(0),
  },
  (table) => [
    check(
      "roles_key_check",
      sql`${table.key} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(${table.key}) between 2 and 64`,
    ),
    check("roles_name_check", sql`localized_text_is_valid(${table.name}, 1, 64)`),
    uniqueIndex("roles_name_en_key").on(sql`lower(${table.name}->>'en')`),
    uniqueIndex("roles_name_zh_key").on(sql`lower(${table.name}->>'zh-CN')`),
  ],
);
export const rolePermissions = pgTable(
  "role_permissions",
  {
    roleId: uuid().notNull(),
    permission: text().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.roleId, table.permission] }),
    foreignKey({
      name: "role_permissions_role_id_fkey",
      columns: [table.roleId],
      foreignColumns: [roles.id],
    }).onDelete("cascade"),
    check(
      "role_permissions_permission_check",
      sql`${table.permission} ~ '^[a-z][a-zA-Z]*\\.[a-z][a-zA-Z]*$'`,
    ),
  ],
);
export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid().notNull(),
    roleId: uuid().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.roleId] }),
    foreignKey({
      name: "user_roles_user_id_fkey",
      columns: [table.userId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "user_roles_role_id_fkey",
      columns: [table.roleId],
      foreignColumns: [roles.id],
    }).onDelete("cascade"),
    index("user_roles_role_id_idx").on(table.roleId),
  ],
);
