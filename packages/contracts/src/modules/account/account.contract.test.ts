import { expect, it } from "vite-plus/test";

import { getAccess } from "#/common/utils/access.util.ts";
import { AUTHORIZATION } from "#/permissions/constants/authorization.constants.ts";

import { accountContract } from "./account.contract.ts";
import { accountMeOutputSchema } from "./schemas/account-me.schema.ts";
import {
  listSessionsOutputSchema,
  revokeSessionInputSchema,
  revokeOtherSessionsOutputSchema,
} from "./schemas/account-sessions.schema.ts";
import { twoFactorStatusOutputSchema } from "./schemas/two-factor-status.schema.ts";
import { updateProfileInputSchema } from "./schemas/update-profile.schema.ts";

it("exposes six full-authentication self-service operations beside the existing five", () => {
  expect(Object.keys(accountContract)).toHaveLength(11);
  const operations = [
    "getTwoFactorStatus",
    "updateProfile",
    "listSecurityActivity",
    "listSessions",
    "revokeSession",
    "revokeOtherSessions",
  ] as const;
  expect(operations).toHaveLength(6);
  for (const operation of operations) {
    expect(getAccess(accountContract[operation])).toStrictEqual({
      authorization: AUTHORIZATION.NONE,
    });
  }
  expect(accountContract.updateProfile["~orpc"].outputSchemas).toStrictEqual([
    accountMeOutputSchema,
  ]);
  expect(accountContract.getTwoFactorStatus["~orpc"].outputSchemas).toStrictEqual([
    twoFactorStatusOutputSchema,
  ]);
});

it("validates profile writes and safe session DTOs at the contract boundary", () => {
  const profile = updateProfileInputSchema;
  expect(accountContract.updateProfile["~orpc"].inputSchemas).toStrictEqual([profile]);
  expect(profile.parse({ name: "  Member  " })).toStrictEqual({ name: "Member" });
  for (const input of [
    { name: "" },
    { name: "a".repeat(101) },
    { name: "Member", userId: crypto.randomUUID() },
  ]) {
    expect(profile.safeParse(input).success).toBe(false);
  }
  const session = {
    id: crypto.randomUUID(),
    ipAddress: null,
    userAgent: null,
    createdAt: "2026-10-14T00:00:00Z",
    lastActiveAt: "2026-10-14T00:00:00Z",
    isCurrent: true,
  };
  const output = listSessionsOutputSchema;
  expect(accountContract.listSessions["~orpc"].outputSchemas).toStrictEqual([output]);
  expect(output.parse({ items: [{ ...session, token: "private" }] })).toStrictEqual({
    items: [session],
  });
  expect(output.safeParse({ items: [{ ...session, lastActiveAt: "-infinity" }] }).success).toBe(
    false,
  );
  expect(
    revokeSessionInputSchema.safeParse({
      sessionId: session.id,
      userId: session.id,
    }).success,
  ).toBe(false);
  expect(revokeOtherSessionsOutputSchema.safeParse({ revoked: 1 }).success).toBe(false);
});
