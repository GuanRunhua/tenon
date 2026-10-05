import { expect, it } from "vite-plus/test";

import { userTargetSchema } from "./user-target.schema.ts";

const USER_ID = "019a17e4-3c4b-7000-8000-000000000001";

it("requires only a UUID for state operations and successful write results", () => {
  expect(userTargetSchema).toBeDefined();
  expect(userTargetSchema.parse({ userId: USER_ID })).toStrictEqual({ userId: USER_ID });
  expect(userTargetSchema.safeParse({}).success).toBe(false);
  expect(userTargetSchema.safeParse({ userId: "invalid" }).success).toBe(false);
  expect(userTargetSchema.safeParse({ userId: USER_ID, password: "private" }).success).toBe(false);
});
