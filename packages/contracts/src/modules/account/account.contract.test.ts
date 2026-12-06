import { expect, it } from "vite-plus/test";

import { getAccess } from "#/common/utils/access.util.ts";
import { AUTHORIZATION } from "#/permissions/constants/authorization.constants.ts";

import { accountContract } from "./account.contract.ts";
import { currentAccountSchema } from "./schemas/account-me.schema.ts";
import {
  listPasskeysOutputSchema,
  passkeyNameSchema,
  removePasskeyInputSchema,
  renamePasskeyInputSchema,
  renamePasskeyOutputSchema,
} from "./schemas/account-passkeys.schema.ts";
import {
  listSessionsOutputSchema,
  revokeSessionInputSchema,
  revokeOtherSessionsOutputSchema,
} from "./schemas/account-sessions.schema.ts";
import { getTwoFactorStatusOutputSchema } from "./schemas/two-factor-status.schema.ts";
import { updateProfileInputSchema } from "./schemas/update-profile.schema.ts";

it("exposes nine full-authentication self-service operations beside the existing five", () => {
  expect(Object.keys(accountContract)).toHaveLength(14);
  const operations = [
    "getTwoFactorStatus",
    "updateProfile",
    "listSecurityActivity",
    "listSessions",
    "revokeSession",
    "revokeOtherSessions",
    "listPasskeys",
    "renamePasskey",
    "removePasskey",
  ] as const;
  expect(operations).toHaveLength(9);
  for (const operation of operations) {
    expect(getAccess(accountContract[operation])).toStrictEqual({
      authorization: AUTHORIZATION.NONE,
    });
  }
  expect(accountContract.updateProfile["~orpc"].outputSchemas).toStrictEqual([
    currentAccountSchema,
  ]);
  expect(accountContract.getTwoFactorStatus["~orpc"].outputSchemas).toStrictEqual([
    getTwoFactorStatusOutputSchema,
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

it("trims passkey names to 1–64 characters and exposes only safe passkey rows", () => {
  expect(passkeyNameSchema.parse("  Safari · iOS  ")).toBe("Safari · iOS");
  expect(passkeyNameSchema.parse("a".repeat(64))).toBe("a".repeat(64));
  for (const name of ["", "   ", "a".repeat(65)]) {
    expect(passkeyNameSchema.safeParse(name).success).toBe(false);
  }
  const passkeyId = crypto.randomUUID();
  expect(accountContract.renamePasskey["~orpc"].inputSchemas).toStrictEqual([
    renamePasskeyInputSchema,
  ]);
  expect(renamePasskeyInputSchema.parse({ passkeyId, name: " Key " })).toStrictEqual({
    passkeyId,
    name: "Key",
  });
  expect(
    renamePasskeyInputSchema.safeParse({ passkeyId, name: "Key", userId: passkeyId }).success,
  ).toBe(false);
  expect(removePasskeyInputSchema.safeParse({ passkeyId: "passkey-1" }).success).toBe(false);
  expect(removePasskeyInputSchema.safeParse({ passkeyId, name: "Key" }).success).toBe(false);
  expect(renamePasskeyOutputSchema.parse({ passkeyId })).toStrictEqual({ passkeyId });
  const row = { id: passkeyId, name: null, createdAt: "2026-10-15T00:00:00Z" };
  expect(accountContract.listPasskeys["~orpc"].outputSchemas).toStrictEqual([
    listPasskeysOutputSchema,
  ]);
  expect(
    listPasskeysOutputSchema.parse({
      items: [{ ...row, publicKey: "private", credentialID: "private", counter: 0 }],
    }),
  ).toStrictEqual({ items: [row] });
});
