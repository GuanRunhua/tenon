import { expect, it } from "vite-plus/test";

import {
  resetUserPasswordInputSchema,
  resetUserPasswordOutputSchema,
} from "./reset-user-password.schema.ts";

const USER_ID = "019a17e4-3c4b-7000-8000-000000000001";

it("limits initial-password resets to the target, new password and password reset email choice", () => {
  expect(resetUserPasswordInputSchema).toBeDefined();
  const input = { userId: USER_ID, newPassword: "replacement-password" };
  expect(resetUserPasswordInputSchema.parse(input)).toStrictEqual({
    ...input,
    isPasswordResetEmailRequested: false,
  });
  const invalid = [
    { ...input, userId: "invalid" },
    { ...input, newPassword: "x".repeat(7) },
    { ...input, newPassword: "x".repeat(129) },
    { ...input, newPassword: undefined },
    { ...input, isPasswordResetEmailRequested: "true" },
    { ...input, sendSetupEmail: true },
    { ...input, disabledAt: null },
  ];
  expect(invalid).toHaveLength(7);
  for (const value of invalid) {
    expect(resetUserPasswordInputSchema.safeParse(value).success).toBe(false);
  }
});

it("allows a reset result to omit the email outcome or report sent or failed", () => {
  const result = { userId: USER_ID };
  expect(resetUserPasswordOutputSchema.parse(result)).toStrictEqual(result);
  for (const passwordResetEmailStatus of ["sent", "failed"]) {
    const output = { ...result, passwordResetEmailStatus };
    expect(resetUserPasswordOutputSchema.parse(output)).toStrictEqual(output);
  }
  expect(
    resetUserPasswordOutputSchema.safeParse({ ...result, passwordResetEmailStatus: "requested" })
      .success,
  ).toBe(false);
});
