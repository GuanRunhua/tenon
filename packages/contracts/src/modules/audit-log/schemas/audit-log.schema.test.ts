import { expect, expectTypeOf, it } from "vite-plus/test";

import type { AuditAction } from "#/modules/audit-log/constants/audit-actions.constants.ts";

import { auditDetailsSchema, auditLogSchema, auditTargetSchema } from "./audit-log.schema.ts";

const USER_ID = "019a17e4-3c4b-7000-8000-000000000001";
const ACTOR_ID = "019a17e4-3c4b-7000-8000-000000000002";

it("accepts unknown change fields with any JSON values and every typed extra", () => {
  const details = {
    changes: {
      nameEn: { from: null, to: "Editor" },
      roles: { from: ["a"], to: ["a", "b"] },
      unknown: { from: { nested: [1, true] }, to: null },
    },
    addedUserIds: [USER_ID],
    removedUserIds: [],
    setupEmailRequested: true,
    welcomeEmailRequested: true,
    passwordResetEmailRequested: false,
    email: "attempt@example.test",
    key: "editor",
    revokedSessionCount: 0,
    affectedUserAgent: null,
    passkeyName: "Safari · iOS",
    passkeysRemoved: 0,
  };
  expect(auditDetailsSchema.parse(details)).toStrictEqual(details);
  expect(auditDetailsSchema.parse({})).toStrictEqual({});
});

const invalidDetails = [
  { name: "unknown extra", details: { legacy: true } },
  { name: "change without to", details: { changes: { name: { from: "a" } } } },
  { name: "change with extra key", details: { changes: { name: { from: "a", to: "b", at: 1 } } } },
  { name: "non-UUID member", details: { addedUserIds: ["user-1"] } },
  { name: "negative passkey count", details: { passkeysRemoved: -1 } },
];
it("retains five rejected detail shapes", () => {
  expect(invalidDetails).toHaveLength(5);
});
it.each(invalidDetails)("rejects details with $name", ({ details }) => {
  expect(auditDetailsSchema.safeParse(details).success).toBe(false);
});

it("discriminates user and role targets with their own name shapes", () => {
  const user = { type: "user", name: "Ada", email: "ada@example.test", deleted: true };
  const role = { type: "role", key: "editor", name: { en: "Editor" }, deleted: false };
  expect(auditTargetSchema.parse(user)).toStrictEqual(user);
  expect(auditTargetSchema.parse(role)).toStrictEqual(role);
  expect(auditTargetSchema.safeParse({ ...user, type: "role" }).success).toBe(false);
  expect(auditTargetSchema.safeParse({ ...role, email: "x@example.test" }).success).toBe(false);
  expect(auditTargetSchema.safeParse({ ...role, type: "group" }).success).toBe(false);
});

it("lists every public record field and rejects unlisted actions", () => {
  const item = {
    id: "019a17e4-3c4b-7000-8000-000000000003",
    occurredAt: "2026-10-11T00:00:00.000Z",
    action: "user.create",
    targetType: "user",
    targetId: null,
    target: null,
    outcome: "failure",
    errorCode: "EMAIL_TAKEN",
    actorId: ACTOR_ID,
    actorName: "Admin",
    actorEmail: "admin@example.test",
    actorDeleted: false,
    requestId: "request-1",
    ipAddress: null,
    userAgent: null,
    details: { email: "taken@example.test" },
    references: { users: [], roles: [] },
  };
  expect(auditLogSchema.parse(item)).toStrictEqual(item);
  expect(
    auditLogSchema.parse({ ...item, actorId: null, actorName: null, actorEmail: null }),
  ).toMatchObject({ actorId: null, actorName: null, actorEmail: null });
  expect(auditLogSchema.safeParse({ ...item, action: "user.export" }).success).toBe(false);
  expect(auditLogSchema.safeParse({ ...item, actorRole: "admin" }).success).toBe(false);
  expectTypeOf<"user.export">().not.toExtend<AuditAction>();
});

it("groups every append-only action exactly once and retains a fixed security history allowlist", async () => {
  const { AUDIT_ACTIONS } =
    await import("#/modules/audit-log/constants/audit-actions.constants.ts");
  const { AUDIT_ACTION_GROUPS, SECURITY_ACTIVITY_ACTIONS } =
    await import("#/modules/audit-log/constants/audit-action-groups.constants.ts");
  const grouped = Object.values(AUDIT_ACTION_GROUPS).flat();
  expect(grouped).toHaveLength(32);
  expect([...grouped].sort()).toStrictEqual([...AUDIT_ACTIONS].sort());
  expect(new Set(grouped).size).toBe(32);
  expect(AUDIT_ACTIONS.slice(-7)).toStrictEqual([
    "user.addAuthenticator",
    "user.addPasskey",
    "user.removePasskey",
    "user.sendWelcomeEmail",
    "email.sendTest",
    "user.undoDelete",
    "role.undoDelete",
  ]);
  expect(SECURITY_ACTIVITY_ACTIONS).toHaveLength(16);
  expect(SECURITY_ACTIVITY_ACTIONS).toContain("user.addAuthenticator");
  expect(SECURITY_ACTIVITY_ACTIONS).toContain("user.addPasskey");
  expect(SECURITY_ACTIVITY_ACTIONS).toContain("user.removePasskey");
  expect(SECURITY_ACTIVITY_ACTIONS).toContain("user.resetPassword");
  expect(SECURITY_ACTIVITY_ACTIONS).not.toContain("user.update");
});
