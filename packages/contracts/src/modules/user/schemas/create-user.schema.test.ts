import { expect, it } from "vite-plus/test";

import { createUserInputSchema } from "./create-user.schema.ts";
import { resetUserPasswordInputSchema } from "./reset-user-password.schema.ts";

const USER_ID = "019a17e4-3c4b-7000-8000-000000000001";
const CREATE_INPUT = { name: "Member", email: "member@example.test", password: "password-1" };

it("normalizes names and email while keeping the initial password without an inline welcome email flag", () => {
  expect(createUserInputSchema).toBeDefined();
  expect(
    createUserInputSchema.parse({
      name: "  Member  ",
      email: " MEMBER@EXAMPLE.TEST ",
      password: " password-1 ",
    }),
  ).toStrictEqual({
    name: "Member",
    email: "member@example.test",
    password: " password-1 ",
  });
  expect(createUserInputSchema.safeParse({ ...CREATE_INPUT, sendSetupEmail: true }).success).toBe(
    false,
  );
  expect(
    resetUserPasswordInputSchema.parse({ userId: USER_ID, newPassword: "password-1" })
      .isPasswordResetEmailRequested,
  ).toBe(false);
});

it("accepts exact name and password length bounds for creation and reset", () => {
  expect(createUserInputSchema).toBeDefined();
  expect(resetUserPasswordInputSchema).toBeDefined();
  for (const name of ["a", "a".repeat(100)]) {
    for (const password of ["x".repeat(8), "x".repeat(128)]) {
      expect(createUserInputSchema.safeParse({ ...CREATE_INPUT, name, password }).success).toBe(
        true,
      );
      expect(
        resetUserPasswordInputSchema.safeParse({ userId: USER_ID, newPassword: password }).success,
      ).toBe(true);
    }
  }
});

const INVALID_CREATES = [
  { ...CREATE_INPUT, name: " \t " },
  { ...CREATE_INPUT, name: "a".repeat(101) },
  { ...CREATE_INPUT, name: undefined },
  { ...CREATE_INPUT, email: "invalid" },
  { ...CREATE_INPUT, email: undefined },
  { ...CREATE_INPUT, password: "x".repeat(7) },
  { ...CREATE_INPUT, password: "x".repeat(129) },
  { ...CREATE_INPUT, password: undefined },
  { ...CREATE_INPUT, sendSetupEmail: "true" },
  { ...CREATE_INPUT, isSuperAdmin: true },
  { ...CREATE_INPUT, isPasswordSetupRequired: false },
  { ...CREATE_INPUT, disabledAt: null },
  { ...CREATE_INPUT, deletedAt: null },
  { ...CREATE_INPUT, role: "admin" },
  { ...CREATE_INPUT, locale: "zh-CN" },
];

it("retains all fifteen invalid create inputs", () => {
  expect(INVALID_CREATES).toHaveLength(15);
});

it.each(INVALID_CREATES)("rejects an invalid or undeclared creation field %#", (input) => {
  expect(createUserInputSchema).toBeDefined();
  expect(createUserInputSchema.safeParse(input).success).toBe(false);
});
