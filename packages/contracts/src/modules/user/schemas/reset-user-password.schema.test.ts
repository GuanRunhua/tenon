import { expect, it } from "vite-plus/test";

import { resetUserPasswordInputSchema } from "./reset-user-password.schema.ts";

const USER_ID = "019a17e4-3c4b-7000-8000-000000000001";

it("limits initial-password resets to the target, new password and mail choice", () => {
  expect(resetUserPasswordInputSchema).toBeDefined();
  const input = { userId: USER_ID, newPassword: "replacement-password" };
  expect(resetUserPasswordInputSchema.parse(input)).toStrictEqual({
    ...input,
    sendSetupEmail: false,
  });
  const invalid = [
    { ...input, userId: "invalid" },
    { ...input, newPassword: "x".repeat(7) },
    { ...input, newPassword: "x".repeat(129) },
    { ...input, newPassword: undefined },
    { ...input, sendSetupEmail: "true" },
    { ...input, disabledAt: null },
  ];
  expect(invalid).toHaveLength(6);
  for (const value of invalid) {
    expect(resetUserPasswordInputSchema.safeParse(value).success).toBe(false);
  }
});
