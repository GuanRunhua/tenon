import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vitest";

import { createTestRuntime } from "#test/runtime.ts";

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
    createdAt: expect.any(Date),
    updatedAt: expect.any(Date),
  });
  expect(preference?.id[14]).toBe("7");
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
