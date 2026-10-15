import { expect, it } from "vite-plus/test";

import { twoFactorStatusOutputSchema } from "./two-factor-status.schema.ts";

it("exposes only safe factor state and a nonnegative backup-code count", () => {
  expect(
    twoFactorStatusOutputSchema.parse({
      twoFactorEnabled: true,
      hasAuthenticator: false,
      backupCodesRemaining: 10,
    }),
  ).toStrictEqual({ twoFactorEnabled: true, hasAuthenticator: false, backupCodesRemaining: 10 });
  expect(
    twoFactorStatusOutputSchema.safeParse({
      twoFactorEnabled: true,
      hasAuthenticator: true,
      backupCodesRemaining: -1,
    }).success,
  ).toBe(false);
  expect(
    twoFactorStatusOutputSchema.safeParse({
      twoFactorEnabled: true,
      hasAuthenticator: true,
      backupCodesRemaining: 10,
      secret: "hidden",
    }).success,
  ).toBe(false);
});
