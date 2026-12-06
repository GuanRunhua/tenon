import { expect, it } from "vite-plus/test";

import { getTwoFactorStatusOutputSchema } from "./two-factor-status.schema.ts";

it("exposes only safe factor state and a nonnegative backup-code count", () => {
  expect(
    getTwoFactorStatusOutputSchema.parse({
      twoFactorEnabled: true,
      hasAuthenticator: false,
      backupCodesRemaining: 10,
    }),
  ).toStrictEqual({ twoFactorEnabled: true, hasAuthenticator: false, backupCodesRemaining: 10 });
  expect(
    getTwoFactorStatusOutputSchema.safeParse({
      twoFactorEnabled: true,
      hasAuthenticator: true,
      backupCodesRemaining: -1,
    }).success,
  ).toBe(false);
  expect(
    getTwoFactorStatusOutputSchema.safeParse({
      twoFactorEnabled: true,
      hasAuthenticator: true,
      backupCodesRemaining: 10,
      secret: "hidden",
    }).success,
  ).toBe(false);
});
