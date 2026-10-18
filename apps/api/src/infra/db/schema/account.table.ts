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

export const userPreferences = pgTable(
  "user_preferences",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    userId: uuid().notNull().unique("user_preferences_user_id_key"),
    locale: text({ enum: ["en", "zh-CN"] })
      .notNull()
      .default("en"),
    themeMode: text({ enum: ["light", "dark", "system"] })
      .notNull()
      .default("system"),
    brandColor: text().notNull().default("#245fd4"),
    layout: jsonb().notNull().default({}),
    appearanceOptions: jsonb().notNull().default({}),
    preferences: jsonb()
      .notNull()
      .default({ themeMode: "system", tokens: { colors: { primary: "#245fd4" } } }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => sql`now()`),
  },
  (table) => [
    foreignKey({
      name: "user_preferences_user_id_fkey",
      columns: [table.userId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
    check("user_preferences_preferences_check", sql`jsonb_typeof(${table.preferences}) = 'object'`),
    check(
      "user_preferences_preferences_mode_check",
      sql`coalesce(${table.preferences}->>'themeMode' in ('light', 'dark', 'system'), false)`,
    ),
    check(
      "user_preferences_preferences_primary_check",
      sql`coalesce(${table.preferences}#>>'{tokens,colors,primary}' ~ '^#[0-9a-f]{6}$', false)`,
    ),
    check("user_preferences_locale_check", sql`${table.locale} in ('en', 'zh-CN')`),
    check(
      "user_preferences_theme_mode_check",
      sql`${table.themeMode} in ('light', 'dark', 'system')`,
    ),
    check("user_preferences_brand_color_check", sql`${table.brandColor} ~ '^#[0-9a-f]{6}$'`),
    check("user_preferences_layout_check", sql`jsonb_typeof(${table.layout}) = 'object'`),
    check(
      "user_preferences_appearance_options_check",
      sql`jsonb_typeof(${table.appearanceOptions}) = 'object'`,
    ),
  ],
);
