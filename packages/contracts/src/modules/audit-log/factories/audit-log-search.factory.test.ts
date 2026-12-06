import { expect, expectTypeOf, it } from "vite-plus/test";
import type { z } from "zod";

import { AUDIT_ACTIONS } from "#/modules/audit-log/constants/audit-actions.constants.ts";

import { auditLogSearchConfig } from "./audit-log-search.factory.ts";

const TARGET_ID = "019a17e4-3c4b-7000-8000-000000000001";
const ACTOR_ID = "019a17e4-3c4b-7000-8000-000000000002";

it("declares occurrence, enum and actor filters with actor keywords and newest-first order", () => {
  expect(auditLogSearchConfig.keywordFields).toStrictEqual(["actorName", "actorEmail"]);
  expect(auditLogSearchConfig.filters).toStrictEqual({
    occurredAt: { type: "dateTime" },
    action: { type: "enum", values: AUDIT_ACTIONS },
    targetType: { type: "enum", values: ["user", "role", "email"] },
    outcome: { type: "enum", values: ["success", "failure"] },
    actorId: { type: "reference", nullable: true },
  });
  expect(auditLogSearchConfig.sort).toStrictEqual(["occurredAt"]);
  expect(auditLogSearchConfig.cursorInput.parse({ pagination: "cursor" })).toStrictEqual({
    pagination: "cursor",
    pageSize: 20,
    sort: "-occurredAt",
  });
  expectTypeOf<z.output<typeof auditLogSearchConfig.cursorInput>["sort"]>().toEqualTypeOf<
    "occurredAt" | "-occurredAt"
  >();
});

it("pages only by cursor and keeps the target scope through cursor input", () => {
  const input = auditLogSearchConfig.cursorInput;
  expect(input.safeParse({}).success).toBe(false);
  expect(input.safeParse({ pagination: "offset" }).success).toBe(false);
  expect(input.safeParse({ pagination: "cursor", page: 2 }).success).toBe(false);
  expect(input.parse({ pagination: "cursor", targetId: TARGET_ID }).targetId).toBe(TARGET_ID);
  expect(input.safeParse({ pagination: "cursor", targetId: "user-1" }).success).toBe(false);
  expect(input.parse({ pagination: "cursor", targetType: "user" })).not.toHaveProperty(
    "targetType",
  );
});

it("accepts actor membership and rejects undeclared or non-membership conditions", () => {
  const filter = {
    combinator: "and",
    rules: [
      { field: "actorId", operator: "notIn", value: [ACTOR_ID] },
      { field: "action", operator: "in", value: ["user.create", "role.delete"] },
    ],
  };
  const input = auditLogSearchConfig.cursorInput;
  expect(input.parse({ pagination: "cursor", filter }).filter).toStrictEqual(filter);
  const rejected = [
    { field: "actorId", operator: "=", value: ACTOR_ID },
    { field: "actorName", operator: "contains", value: "Ada" },
    { field: "targetId", operator: "in", value: [TARGET_ID] },
    { field: "action", operator: "=", value: "user.export" },
  ];
  expect(rejected).toHaveLength(4);
  for (const rule of rejected) {
    expect(
      input.safeParse({ pagination: "cursor", filter: { combinator: "and", rules: [rule] } })
        .success,
    ).toBe(false);
  }
  expect(input.safeParse({ pagination: "cursor", sort: "actorName" }).success).toBe(false);
});
