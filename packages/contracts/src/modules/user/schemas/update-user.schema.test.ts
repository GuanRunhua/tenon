import { expect, it } from "vite-plus/test";

import { updateUserInputSchema } from "./update-user.schema.ts";

const USER_ID = "019a17e4-3c4b-7000-8000-000000000001";

it("limits renaming to the target UUID and a normalized name", () => {
  expect(updateUserInputSchema).toBeDefined();
  expect(updateUserInputSchema.parse({ userId: USER_ID, name: " Member " })).toStrictEqual({
    userId: USER_ID,
    name: "Member",
  });
  const invalid = [
    { userId: "invalid", name: "Member" },
    { userId: USER_ID, name: " " },
    { userId: USER_ID, name: "a".repeat(101) },
    { userId: USER_ID, name: "Member", email: "new@example.test" },
    { userId: USER_ID, name: "Member", isSuperAdmin: true },
  ];
  expect(invalid).toHaveLength(5);
  for (const input of invalid) {
    expect(updateUserInputSchema.safeParse(input).success).toBe(false);
  }
});
