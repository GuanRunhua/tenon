import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTableCreator,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth.table.ts";
const pgTable = pgTableCreator((name) => name, "snake_case");
export const roles = pgTable(
  "roles",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    key: text().notNull().unique("roles_key_key"),
    nameEn: text().notNull(),
    nameZh: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    check(
      "roles_key_check",
      sql`${table.key} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(${table.key}) between 2 and 64`,
    ),
    check(
      "roles_name_en_check",
      sql`char_length(${table.nameEn}) between 1 and 64 and ${table.nameEn} = btrim(${table.nameEn})`,
    ),
    check(
      "roles_name_zh_check",
      sql`${table.nameZh} is null or (char_length(${table.nameZh}) between 1 and 64 and ${table.nameZh} = btrim(${table.nameZh}))`,
    ),
    uniqueIndex("roles_name_en_key").on(sql`lower(${table.nameEn})`),
    uniqueIndex("roles_name_zh_key").on(sql`lower(coalesce(${table.nameZh}, ${table.nameEn}))`),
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
