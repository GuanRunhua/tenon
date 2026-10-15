import { expect, expectTypeOf, it } from "vite-plus/test";

import {
  listSecurityActivityInputSchema,
  securityActivitySchema,
} from "./security-activity.schema.ts";
import type { SecurityActivity } from "./security-activity.schema.ts";

it("accepts only a cursor and rejects caller-owned scope or query policy", () => {
  expect(listSecurityActivityInputSchema.parse({})).toStrictEqual({});
  const keys = ["userId", "targetId", "filter", "sort", "pageSize"];
  expect(keys).toHaveLength(5);
  for (const key of keys) {
    expect(listSecurityActivityInputSchema.safeParse({ [key]: "x" }).success).toBe(false);
  }
});
it("preserves recorded zero and exposes no identity, request or credential material", () => {
  const item = {
    id: "019a17e4-3c4b-7000-8000-000000000001",
    occurredAt: "2026-10-14T00:00:00Z",
    action: "user.revokeOtherSessions",
    outcome: "success",
    errorCode: null,
    ipAddress: null,
    userAgent: null,
    administratorName: null,
    revokedSessionCount: 0,
    affectedUserAgent: null,
    passkeyName: null,
  };
  expect(securityActivitySchema.parse(item)).toStrictEqual(item);
  expect(
    securityActivitySchema.parse({
      ...item,
      action: "user.addPasskey",
      passkeyName: "Chrome · macOS",
    }).passkeyName,
  ).toBe("Chrome · macOS");
  const { passkeyName: _passkeyName, ...withoutPasskeyName } = item;
  expect(securityActivitySchema.safeParse(withoutPasskeyName).success).toBe(false);
  expect(securityActivitySchema.parse({ ...item, action: "user.addAuthenticator" }).action).toBe(
    "user.addAuthenticator",
  );
  expect(securityActivitySchema.safeParse({ ...item, revokedSessionCount: -1 }).success).toBe(
    false,
  );
  expect(securityActivitySchema.safeParse({ ...item, requestId: "private" }).success).toBe(false);
  expectTypeOf<
    Extract<keyof SecurityActivity, "actorId" | "email" | "requestId" | "password" | "token">
  >().toBeNever();
});
