import { expect, it } from "vite-plus/test";

import { updateUserInputSchema } from "./update-user.schema.ts";

const USER_ID = "019a17e4-3c4b-7000-8000-000000000001";

it("limits renaming to the target UUID and a normalized name", () => {
  expect(updateUserInputSchema).toBeDefined();
  expect(
    updateUserInputSchema.parse({ userId: USER_ID, name: " Member ", version: 0 }),
  ).toStrictEqual({
    userId: USER_ID,
    name: "Member",
    version: 0,
  });
  const invalid = [
    { userId: "invalid", name: "Member", version: 0 },
    { userId: USER_ID, name: " ", version: 0 },
    { userId: USER_ID, name: "a".repeat(101), version: 0 },
    { userId: USER_ID, name: "Member", version: 0, email: "new@example.test" },
    { userId: USER_ID, name: "Member", version: 0, isSuperAdmin: true },
    { userId: USER_ID, name: "Member" },
  ];
  expect(invalid).toHaveLength(6);
  for (const input of invalid) {
    expect(updateUserInputSchema.safeParse(input).success).toBe(false);
  }
});
