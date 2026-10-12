import { expect, expectTypeOf, it } from "vite-plus/test";
import type { z } from "zod";

import { PERMISSIONS } from "#/permissions/constants/permission-catalog.constants.ts";
import type { Permission } from "#/permissions/constants/permission-catalog.constants.ts";

import { accountMeOutputSchema } from "./account-me.schema.ts";
import { appearanceSchema } from "./preferences.schema.ts";

const ACCOUNT = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  email: "member@example.test",
  name: "Member",
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en",
  appearance: appearanceSchema.parse({}),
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
    const account = { ...ACCOUNT, permissions: [], appearance: { ...ACCOUNT.appearance, radius } };
    expect(accountMeOutputSchema.parse(account)).toStrictEqual(account);
  }
  const invalid = [26, -2, 1, 1.5];
  expect(invalid).toHaveLength(4);
  for (const radius of invalid) {
    expect(
      accountMeOutputSchema.safeParse({
        ...ACCOUNT,
        permissions: [],
        appearance: { ...ACCOUNT.appearance, radius },
      }).success,
    ).toBe(false);
  }
});
