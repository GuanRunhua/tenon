import { expect, it } from "vite-plus/test";

import { defineAbilityFor, PERMISSIONS } from "@tenon/contracts/permissions";

import { getRoleMenuItems, hasAnyRoleOperation } from "./role-menu-items.util.ts";
it("ordinary full grants never authorize super-admin writes, while member reads require user.read", () => {
  for (const isSuperAdmin of [false, true]) {
    for (const status of ["active", "deleted"] as const) {
      for (const grants of [
        [],
        ["role.read"],
        ["role.read", "auditLog.read"],
        PERMISSIONS,
      ] as const) {
        const items = getRoleMenuItems({ status }, isSuperAdmin, defineAbilityFor(grants), {
          label: (operation) => operation,
          onSelect() {},
        }).map((item) => item.key);
        const expected: string[] = [];
        if (status === "deleted") {
          if (isSuperAdmin) {
            expected.push("restore");
          }
        } else {
          if (isSuperAdmin) {
            expected.push("update");
          }
          if (grants.some((key) => key === "user.read")) {
            expected.push("members");
          }
          if (isSuperAdmin) {
            expected.push("delete");
          }
        }
        // Active and deleted roles both end with their read-only operation log.
        if (grants.some((key) => key === "auditLog.read")) {
          expected.push("auditHistory");
        }
        expect(items).toStrictEqual(expected);
      }
    }
  }
});

it("shows the actions column exactly when some role operation policy passes", () => {
  for (const isSuperAdmin of [false, true]) {
    for (const grants of [
      [],
      ["role.read"],
      ["user.read"],
      ["auditLog.read"],
      PERMISSIONS,
    ] as const) {
      expect(hasAnyRoleOperation({ ability: defineAbilityFor(grants), isSuperAdmin })).toBe(
        isSuperAdmin || grants.some((key) => key === "user.read" || key === "auditLog.read"),
      );
    }
  }
});
