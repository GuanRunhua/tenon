import { expect, it } from "vite-plus/test";

import { userSchema } from "./user.schema.ts";

const USER_ID = "019a17e4-3c4b-7000-8000-000000000001";

it("exposes exactly the public user row and all four known statuses", () => {
  expect(userSchema).toBeDefined();
  const row = {
    id: USER_ID,
    name: "Member",
    email: "member@example.test",
    status: "active",
    isSuperAdmin: false,
    roles: [],
    createdAt: "2026-10-05T00:00:00.000Z",
  };
  expect(userSchema.parse({ ...row, password: "private", disabledAt: null })).toStrictEqual(row);
  const statuses = ["active", "password-setup-required", "disabled", "deleted"];
  expect(statuses).toHaveLength(4);
  for (const status of statuses) {
    expect(userSchema.safeParse({ ...row, status }).success).toBe(true);
  }
  expect(userSchema.safeParse({ ...row, status: "unknown" }).success).toBe(false);
  expect(userSchema.safeParse({ ...row, createdAt: "invalid" }).success).toBe(false);
});
