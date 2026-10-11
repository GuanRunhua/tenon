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
    email: "attempt@example.test",
    key: "editor",
  };
  expect(auditDetailsSchema.parse(details)).toStrictEqual(details);
  expect(auditDetailsSchema.parse({})).toStrictEqual({});
});

const invalidDetails = [
  { name: "unknown extra", details: { legacy: true } },
  { name: "change without to", details: { changes: { name: { from: "a" } } } },
  { name: "change with extra key", details: { changes: { name: { from: "a", to: "b", at: 1 } } } },
  { name: "non-UUID member", details: { addedUserIds: ["user-1"] } },
];
it("retains four rejected detail shapes", () => {
  expect(invalidDetails).toHaveLength(4);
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
  expect(auditLogSchema.safeParse({ ...item, action: "user.export" }).success).toBe(false);
  expect(auditLogSchema.safeParse({ ...item, actorRole: "admin" }).success).toBe(false);
  expectTypeOf<"user.export">().not.toExtend<AuditAction>();
});
