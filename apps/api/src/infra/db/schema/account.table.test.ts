import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vite-plus/test";

import { createTestRuntime } from "#test/runtime.ts";
import {
  DEFAULT_BRAND_COLOR,
  DEFAULT_LAYOUT_PREFERENCES,
  DEFAULT_THEME_MODE,
  layoutPreferencesSchema,
  localeSchema,
  themeModeSchema,
} from "@tenon/contracts/schemas";

import { userPreferences } from "./account.table.ts";
import { users } from "./auth.table.ts";

let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});

it("enforces preference defaults, locale, uniqueness and the cascading user relationship in PostgreSQL", async () => {
  const [user] = await runtime.db
    .insert(users)
    .values({ name: "Preferences", email: `${crypto.randomUUID()}@example.test` })
    .returning({ id: users.id });
  if (!user) {
    throw new Error("Expected a user fixture");
  }
  const [preference] = await runtime.db
    .insert(userPreferences)
    .values({ userId: user.id })
    .returning();
  expect(preference).toMatchObject({
    userId: user.id,
    locale: "en",
    themeMode: DEFAULT_THEME_MODE,
    brandColor: DEFAULT_BRAND_COLOR,
    layout: {},
    appearanceOptions: {},
    preferences: { themeMode: "system", tokens: { colors: { primary: "#245fd4" } } },
    createdAt: expect.any(Date),
    updatedAt: expect.any(Date),
  });
  expect(preference?.id[14]).toBe("7");
  expect(layoutPreferencesSchema.parse(preference?.layout)).toStrictEqual(
    DEFAULT_LAYOUT_PREFERENCES,
  );
  expect(themeModeSchema.options).toHaveLength(3);
  for (const themeMode of themeModeSchema.options) {
    await runtime.pool.query("update user_preferences set theme_mode = $1 where user_id = $2", [
      themeMode,
      user.id,
    ]);
  }
  expect(localeSchema.options).toHaveLength(2);
  for (const locale of localeSchema.options) {
    await runtime.pool.query("update user_preferences set locale = $1 where user_id = $2", [
      locale,
      user.id,
    ]);
  }
  await expect(
    runtime.pool.query("update user_preferences set locale = $1 where user_id = $2", [
      "fr",
      user.id,
    ]),
  ).rejects.toMatchObject({ code: "23514", constraint: "user_preferences_locale_check" });
  await expect(
    runtime.pool.query("update user_preferences set locale = null where user_id = $1", [user.id]),
  ).rejects.toMatchObject({ code: "23502" });
  await expect(
    runtime.pool.query("insert into user_preferences (user_id) values ($1)", [user.id]),
  ).rejects.toMatchObject({ code: "23505", constraint: "user_preferences_user_id_key" });
  await expect(
    runtime.pool.query("insert into user_preferences (user_id) values ($1)", [crypto.randomUUID()]),
  ).rejects.toMatchObject({ code: "23503", constraint: "user_preferences_user_id_fkey" });
  await expect(
    runtime.pool.query("insert into user_preferences (user_id) values (null)"),
  ).rejects.toMatchObject({ code: "23502" });
  await runtime.db.delete(users).where(eq(users.id, user.id));
  expect(
    await runtime.db.query.userPreferences.findMany({ where: { userId: user.id } }),
  ).toStrictEqual([]);
});

it("stamps updated_at with database time unless the update sets it", () => {
  const { db } = runtime;
  expect(db.update(userPreferences).set({ locale: "en" }).toSQL().sql).toBe(
    'update "user_preferences" set "locale" = $1, "updated_at" = now()',
  );
  expect(
    db
      .update(userPreferences)
      .set({ locale: "en", updatedAt: new Date(0) })
      .toSQL().sql,
  ).toBe('update "user_preferences" set "locale" = $1, "updated_at" = $2');
});

it("constrains appearance scalars and JSON object shape in PostgreSQL", async () => {
  const [user] = await runtime.db
    .insert(users)
    .values({ name: "Appearance", email: `${crypto.randomUUID()}@example.test` })
    .returning({ id: users.id });
  if (!user) {
    throw new Error("Expected a user fixture");
  }
  await runtime.db.insert(userPreferences).values({ userId: user.id });
  const failures = [
    ["theme_mode", "auto", "user_preferences_theme_mode_check"],
    ["brand_color", "#ABCDEF", "user_preferences_brand_color_check"],
    ["brand_color", "#fff", "user_preferences_brand_color_check"],
    ["layout", "[]", "user_preferences_layout_check"],
    ["layout", "null", "user_preferences_layout_check"],
    ["layout", "5", "user_preferences_layout_check"],
    ["appearance_options", "[]", "user_preferences_appearance_options_check"],
    ["appearance_options", "null", "user_preferences_appearance_options_check"],
    ["appearance_options", "5", "user_preferences_appearance_options_check"],
  ] as const;
  expect(failures).toHaveLength(9);
  for (const [column, value, constraint] of failures) {
    // Column names come only from this fixed test table; values stay parameterized.
    await expect(
      runtime.pool.query(`update user_preferences set ${column} = $1 where user_id = $2`, [
        value,
        user.id,
      ]),
    ).rejects.toMatchObject({ code: "23514", constraint });
  }
  for (const column of ["theme_mode", "brand_color", "layout", "appearance_options"]) {
    await expect(
      runtime.pool.query(`update user_preferences set ${column} = null where user_id = $1`, [
        user.id,
      ]),
    ).rejects.toMatchObject({ code: "23502" });
  }
});

it("requires canonical nested mode and primary in PostgreSQL, including absent and JSON null rejection", async () => {
  const [user] = await runtime.db
    .insert(users)
    .values({ name: "Nested", email: `${crypto.randomUUID()}@example.test` })
    .returning({ id: users.id });
  if (!user) {
    throw new Error("Expected user fixture");
  }
  await runtime.db.insert(userPreferences).values({ userId: user.id });
  const invalid = [
    [],
    null,
    {},
    { themeMode: null },
    { themeMode: "auto" },
    { themeMode: "system", tokens: { colors: { primary: null } } },
    { themeMode: "system", tokens: { colors: { primary: "#ABCDEF" } } },
  ];
  expect(invalid).toHaveLength(7);
  for (const preferences of invalid) {
    await expect(
      runtime.pool.query("update user_preferences set preferences = $1::jsonb where user_id = $2", [
        JSON.stringify(preferences),
        user.id,
      ]),
    ).rejects.toMatchObject({ code: "23514" });
  }
  await expect(
    runtime.pool.query("update user_preferences set preferences = null where user_id = $1", [
      user.id,
    ]),
  ).rejects.toMatchObject({ code: "23502" });
});
