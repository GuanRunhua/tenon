import { expect, it } from "vite-plus/test";

import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@tenon/contracts/schemas";

import { newPasswordFormSchema } from "./new-password-form.schema.ts";

function getIssuePaths(value: unknown) {
  return newPasswordFormSchema.safeParse(value).error?.issues.map((issue) => issue.path);
}

it("accepts a confirmed password within the shared length rule", () => {
  const password = "a".repeat(PASSWORD_MIN_LENGTH);
  expect(
    newPasswordFormSchema.safeParse({ newPassword: password, confirmPassword: password }),
  ).toStrictEqual({
    success: true,
    data: { newPassword: password, confirmPassword: password },
  });
  const longest = "a".repeat(PASSWORD_MAX_LENGTH);
  expect(
    newPasswordFormSchema.safeParse({ newPassword: longest, confirmPassword: longest }).success,
  ).toBe(true);
});

it("reports a confirmation that differs from the new password on the confirmation field", () => {
  expect(
    getIssuePaths({ newPassword: "correct horse", confirmPassword: "correct horse!" }),
  ).toStrictEqual([["confirmPassword"]]);
  expect(getIssuePaths({ newPassword: "correct horse", confirmPassword: "" })).toStrictEqual([
    ["confirmPassword"],
  ]);
});

it("reports a new password outside the shared length rule on the new password field", () => {
  const cases = ["a".repeat(PASSWORD_MIN_LENGTH - 1), "a".repeat(PASSWORD_MAX_LENGTH + 1)];
  expect(cases).toHaveLength(2);
  for (const password of cases) {
    expect(getIssuePaths({ newPassword: password, confirmPassword: password })).toStrictEqual([
      ["newPassword"],
    ]);
  }
});
