import { expect, it } from "vite-plus/test";

import type { UserOperation } from "@tenon/contracts";
import { defineAbilityFor, PERMISSIONS } from "@tenon/contracts/permissions";
import { USER_STATUSES } from "@tenon/contracts/schemas";

import { getUserMenuItems, hasAnyUserOperation } from "./user-menu-items.util.ts";

it("covers all 16384 state, sign-in, grant, protected-target and actor combinations", () => {
  const expectedByStatus: Record<(typeof USER_STATUSES)[number], UserOperation[]> = {
    active: ["update", "resetPassword", "setRoles", "revokeSessions", "disable", "delete"],
    "password-setup-required": [
      "update",
      "resetPassword",
      "setRoles",
      "sendWelcomeEmail",
      "revokeSessions",
      "disable",
      "delete",
    ],
    disabled: ["update", "resetPassword", "setRoles", "enable", "delete"],
    deleted: ["restore"],
  };
  let cases = 0;
  expect(PERMISSIONS).toHaveLength(8);
  expect(USER_STATUSES).toHaveLength(4);
  for (const status of USER_STATUSES) {
    for (const lastSignInAt of [null, "2026-11-06T00:00:00.000Z"]) {
      for (let mask = 0; mask < 256; mask++) {
        const grants = PERMISSIONS.filter((_permission, index) => Boolean(mask & (1 << index)));
        for (const isSuperAdmin of [false, true]) {
          for (const isSelf of [false, true]) {
            for (const isActorSuperAdmin of [false, true]) {
              cases++;
              const operations = isSuperAdmin
                ? []
                : expectedByStatus[status].filter((operation) => {
                    if (
                      isSelf &&
                      ["disable", "delete", "resetPassword", "revokeSessions"].includes(operation)
                    ) {
                      return false;
                    }
                    if (operation === "setRoles") {
                      return isActorSuperAdmin;
                    }
                    if (operation === "sendWelcomeEmail") {
                      return lastSignInAt === null && grants.includes("user.create");
                    }
                    if (operation === "update") {
                      return grants.includes("user.update");
                    }
                    if (operation === "resetPassword") {
                      return grants.includes("user.resetPassword");
                    }
                    if (
                      operation === "disable" ||
                      operation === "enable" ||
                      operation === "revokeSessions"
                    ) {
                      return grants.includes("user.disable");
                    }
                    return grants.includes("user.delete");
                  });
              // The read-only log entry closes every row's menu, protected and deleted rows included.
              const expected: string[] = grants.includes("auditLog.read")
                ? [...operations, "auditLog"]
                : operations;
              expect(
                getUserMenuItems(
                  { id: "target", status, isSuperAdmin, lastSignInAt },
                  { id: isSelf ? "target" : "actor", isSuperAdmin: isActorSuperAdmin },
                  defineAbilityFor(grants),
                  { label: (operation) => operation, onSelect() {} },
                ).map((item) => item.key),
              ).toStrictEqual(expected);
            }
          }
        }
      }
    }
  }
  expect(cases).toBe(16384);
});

it("shows the actions column exactly when some user menu policy passes", () => {
  const operationGrants = [
    "user.create",
    "user.update",
    "user.disable",
    "user.delete",
    "user.resetPassword",
    "auditLog.read",
  ];
  for (let mask = 0; mask < 256; mask++) {
    const grants = PERMISSIONS.filter((_permission, index) => Boolean(mask & (1 << index)));
    for (const isSuperAdmin of [false, true]) {
      expect(hasAnyUserOperation({ ability: defineAbilityFor(grants), isSuperAdmin })).toBe(
        isSuperAdmin || grants.some((key) => operationGrants.includes(key)),
      );
    }
  }
});
