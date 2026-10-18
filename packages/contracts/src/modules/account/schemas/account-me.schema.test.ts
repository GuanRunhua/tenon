import { expect, expectTypeOf, it } from "vite-plus/test";
import type { z } from "zod";

import { PERMISSIONS } from "#/permissions/constants/permission-catalog.constants.ts";
import type { Permission } from "#/permissions/constants/permission-catalog.constants.ts";

import { accountMeOutputSchema } from "./account-me.schema.ts";
import { preferencesSchema } from "./preferences.schema.ts";

const ACCOUNT = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  email: "member@example.test",
  name: "Member",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en",
  preferences: preferencesSchema.parse({}),
};

it("requires the explicit permission list for both ordinary and super-administrator accounts", () => {
  expect(
    accountMeOutputSchema.safeParse(ACCOUNT).error?.issues.map(({ path }) => path),
  ).toStrictEqual([["permissions"]]);
  expect(accountMeOutputSchema.parse({ ...ACCOUNT, permissions: [] })).toStrictEqual({
    ...ACCOUNT,
    permissions: [],
  });
  expect(accountMeOutputSchema.parse({ ...ACCOUNT, permissions: PERMISSIONS })).toStrictEqual({
    ...ACCOUNT,
    permissions: [...PERMISSIONS],
  });
  expectTypeOf<z.output<typeof accountMeOutputSchema>["permissions"]>().toEqualTypeOf<
    Permission[]
  >();
});

it("rejects unknown permission keys instead of granting them", () => {
  expect(
    accountMeOutputSchema.safeParse({ ...ACCOUNT, permissions: ["user.unknown"] }).success,
  ).toBe(false);
});

it("accepts the expanded radius in complete account reads and rejects values outside its integer grid", () => {
  for (const radius of [0, 18, 24]) {
    const account = {
      ...ACCOUNT,
      permissions: [],
      preferences: {
        ...ACCOUNT.preferences,
        tokens: {
          ...ACCOUNT.preferences.tokens,
          radius: { ...ACCOUNT.preferences.tokens.radius, basePx: radius },
        },
      },
    };
    expect(accountMeOutputSchema.parse(account)).toStrictEqual(account);
  }
  const invalid = [26, -2, 1, 1.5];
  expect(invalid).toHaveLength(4);
  for (const radius of invalid) {
    expect(
      accountMeOutputSchema.safeParse({
        ...ACCOUNT,
        permissions: [],
        preferences: {
          ...ACCOUNT.preferences,
          tokens: {
            ...ACCOUNT.preferences.tokens,
            radius: { ...ACCOUNT.preferences.tokens.radius, basePx: radius },
          },
        },
      }).success,
    ).toBe(false);
  }
});

it("requires a nullable finite last sign-in instant in complete account responses", () => {
  const { lastSignInAt: _lastSignInAt, ...missing } = { ...ACCOUNT, permissions: [] };
  expect(accountMeOutputSchema.safeParse(missing).success).toBe(false);
  for (const lastSignInAt of [null, "2026-10-14T00:00:00.123456Z"]) {
    const account = { ...ACCOUNT, permissions: [], lastSignInAt };
    expect(accountMeOutputSchema.parse(account)).toStrictEqual(account);
  }
  expect(
    accountMeOutputSchema.safeParse({ ...ACCOUNT, permissions: [], lastSignInAt: "-infinity" })
      .success,
  ).toBe(false);
});
