import { expect, it } from "vite-plus/test";

import { getAccess } from "#/common/utils/access.util.ts";
import { base } from "#/errors/common-errors.base.ts";
import { roleSearchConfig } from "#/modules/role/factories/role-search.factory.ts";
import { roleContract } from "#/modules/role/role.contract.ts";
import { AUTHORIZATION } from "#/permissions/constants/authorization.constants.ts";
import { PERMISSION, PERMISSIONS } from "#/permissions/constants/permission-catalog.constants.ts";
import { toValidationIssues } from "@tenon/exceptions";

import { addRoleMembersInputSchema } from "./add-role-members.schema.ts";
import { createRoleInputSchema } from "./create-role.schema.ts";
import { deleteRoleOutputSchema } from "./delete-role.schema.ts";
import { roleTargetSchema } from "./role-target.schema.ts";
import { roleKeySchema, roleNameSchema, rolePermissionsSchema, roleSchema } from "./role.schema.ts";
import { updateRoleInputSchema } from "./update-role.schema.ts";

const roleId = "019a17e4-3c4b-7000-8000-000000000001";
it("enforces role key and trimmed name bounds", () => {
  for (const key of ["ab", "a1-b2", "a".repeat(64)]) {
    expect(roleKeySchema.safeParse(key).success).toBe(true);
  }
  for (const key of ["a", "a".repeat(65), " Ab", "a_b", "a--b", "-ab", "ab-"]) {
    expect(roleKeySchema.safeParse(key).success).toBe(false);
  }
  expect(roleNameSchema.parse(" 名称 ")).toBe("名称");
  expect(roleNameSchema.safeParse("x".repeat(64)).success).toBe(true);
  for (const name of [" ", "x".repeat(65)]) {
    expect(roleNameSchema.safeParse(name).success).toBe(false);
  }
});
it("requires each write's module read, permitting empty and read-only grants", () => {
  expect(rolePermissionsSchema.parse([])).toStrictEqual([]);
  expect(rolePermissionsSchema.parse([PERMISSION.ROLE.READ])).toStrictEqual(["role.read"]);
  const writes = PERMISSIONS.filter((key) => !key.endsWith(".read"));
  expect(writes).toHaveLength(4);
  for (const permission of writes) {
    expect(rolePermissionsSchema.safeParse([PERMISSION.USER.READ, permission]).success).toBe(true);
    const result = createRoleInputSchema.safeParse({
      key: "ab",
      name: { en: "Role" },
      permissions: [permission],
    });
    expect(result.success).toBe(false);
    expect(toValidationIssues(result.error?.issues ?? [])).toStrictEqual([
      {
        path: ["permissions"],
        code: "PERMISSION_READ_REQUIRED",
        params: { permission: "user.read" },
      },
    ]);
  }
  expect(
    rolePermissionsSchema.safeParse([PERMISSION.USER.READ, PERMISSION.USER.READ]).success,
  ).toBe(false);
  expect(rolePermissionsSchema.safeParse(["unknown.read"]).success).toBe(false);
  for (const authorization of Object.values(AUTHORIZATION)) {
    expect(rolePermissionsSchema.safeParse([authorization]).success).toBe(false);
  }
});
it("keeps role writes strict, immutable keys and distinct bounded member sets", () => {
  expect(
    createRoleInputSchema.parse({ key: "ab", name: { en: " Role " }, permissions: [] }),
  ).toStrictEqual({ key: "ab", name: { en: "Role" }, permissions: [] });
  expect(
    updateRoleInputSchema.safeParse({ roleId, name: {}, permissions: [], version: 0 }).success,
  ).toBe(true);
  expect(
    updateRoleInputSchema.safeParse({
      roleId,
      key: "ab",
      name: {},
      permissions: [],
      version: 0,
    }).success,
  ).toBe(false);
  expect(
    createRoleInputSchema.safeParse({
      key: "ab",
      name: { en: "Role" },
      permissions: [],
      extra: true,
    }).success,
  ).toBe(false);
  expect(addRoleMembersInputSchema.safeParse({ roleId, userIds: [] }).success).toBe(false);
  expect(addRoleMembersInputSchema.safeParse({ roleId, userIds: [roleId, roleId] }).success).toBe(
    false,
  );
  expect(
    addRoleMembersInputSchema.safeParse({ roleId, userIds: [roleId, roleId.toUpperCase()] })
      .success,
  ).toBe(false);
  expect(
    addRoleMembersInputSchema.safeParse({ roleId, userIds: [roleId.toUpperCase()] }).success,
  ).toBe(true);
  const userIds = Array.from(
    { length: 100 },
    (_, i) => `019a17e4-3c4b-7000-8000-${String(i).padStart(12, "0")}`,
  );
  expect(addRoleMembersInputSchema.safeParse({ roleId, userIds }).success).toBe(true);
  expect(
    addRoleMembersInputSchema.safeParse({
      roleId,
      userIds: [...userIds, "019a17e4-3c4b-7000-8000-000000000100"],
    }).success,
  ).toBe(false);
});
it("does not revalidate obsolete dependencies on role output", () => {
  expect(
    roleSchema.safeParse({
      id: roleId,
      key: "ab",
      name: { en: "Role" },
      status: "active",
      permissions: [PERMISSION.USER.CREATE],
      memberCount: 0,
      createdAt: "2026-10-07T00:00:00Z",
      version: 0,
    }).success,
  ).toBe(true);
});
it("preserves SQL-valid Unicode names and counts input bounds in Unicode code points", () => {
  const name = { en: "🧩".repeat(40), "zh-CN": "🎯".repeat(40) };
  const role = roleSchema.parse({
    id: roleId,
    key: "ab",
    name,
    status: "active",
    permissions: [],
    memberCount: 0,
    createdAt: "2026-10-07T00:00:00Z",
    version: 0,
  });
  expect(role.name).toStrictEqual(name);
  expect(createRoleInputSchema.parse({ key: "ab", name, permissions: [] }).name).toStrictEqual(
    name,
  );
  expect(
    updateRoleInputSchema.parse({ roleId, name, permissions: [], version: 0 }).name,
  ).toStrictEqual(name);
  const tooLong = [{ en: "🧩".repeat(65) }, { en: "Valid", "zh-CN": "🎯".repeat(65) }];
  expect(tooLong).toHaveLength(2);
  for (const name of tooLong) {
    expect(createRoleInputSchema.safeParse({ key: "ab", name, permissions: [] }).success).toBe(
      false,
    );
    expect(
      updateRoleInputSchema.safeParse({ roleId, name, permissions: [], version: 0 }).success,
    ).toBe(false);
  }
});
it("declares only role reading and super-admin writes with offset list defaults", () => {
  expect(Object.keys(roleContract)).toStrictEqual([
    "list",
    "create",
    "update",
    "delete",
    "undoDelete",
    "restore",
    "addMembers",
    "removeMember",
  ]);
  for (const [operation, procedure] of Object.entries(roleContract)) {
    expect(getAccess(procedure)).toStrictEqual({
      authorization: operation === "list" ? PERMISSION.ROLE.READ : AUTHORIZATION.SUPER_ADMIN,
    });
  }
  expect(roleSearchConfig.offsetInput.parse({})).toStrictEqual({
    pagination: "offset",
    page: 1,
    pageSize: 20,
    sort: "-createdAt",
  });
  expect(
    roleSearchConfig.offsetInput.safeParse({
      filter: { combinator: "and", rules: [{ field: "status", operator: "=", value: "deleted" }] },
      sort: "key",
    }).success,
  ).toBe(true);
  expect(roleSearchConfig.offsetInput.safeParse({ sort: "nameEn" }).success).toBe(false);
});

it("uses validated role status expressions and keeps the RPC offset-only", () => {
  expect(roleSearchConfig.filters).toStrictEqual({
    status: { type: "enum", values: ["active", "deleted"] },
  });
  expect(roleSearchConfig.offsetInput.safeParse({ pagination: "cursor" }).success).toBe(false);
  expect(roleSearchConfig.offsetInput.safeParse({ after: "cursor" }).success).toBe(false);
  expect(
    roleSearchConfig.offsetInput.safeParse({
      filter: { combinator: "and", rules: [{ field: "status", operator: "=", value: "unknown" }] },
    }).success,
  ).toBe(false);
  expect(roleSearchConfig.offsetInput.parse({ status: "deleted" })).not.toHaveProperty("status");
});

it("normalizes full name maps and patches without materializing absent translations", () => {
  expect(
    createRoleInputSchema.parse({
      key: "ab",
      name: { en: " Editor ", "zh-CN": " 编辑 " },
      permissions: [],
    }).name,
  ).toStrictEqual({ en: "Editor", "zh-CN": "编辑" });
  expect(
    createRoleInputSchema.parse({ key: "ab", name: { en: "Editor" }, permissions: [] }).name,
  ).toStrictEqual({ en: "Editor" });
  for (const name of [
    {},
    { en: null },
    { en: " " },
    { en: "x".repeat(65) },
    { en: "Editor", "zh-CN": null },
    { en: "Editor", "zh-CN": " " },
    { en: "Editor", fr: "Editeur" },
    { en: 1 },
    ["Editor"],
    { en: { text: "Editor" } },
  ]) {
    expect(createRoleInputSchema.safeParse({ key: "ab", name, permissions: [] }).success).toBe(
      false,
    );
  }
  expect(
    updateRoleInputSchema.parse({ roleId, name: { "zh-CN": null }, permissions: [], version: 0 })
      .name,
  ).toStrictEqual({ "zh-CN": null });
  expect(
    updateRoleInputSchema.parse({ roleId, name: { en: " Editor " }, permissions: [], version: 0 })
      .name,
  ).toStrictEqual({ en: "Editor" });
  expect(
    updateRoleInputSchema.parse({ roleId, name: {}, permissions: [], version: 0 }).name,
  ).toStrictEqual({});
  for (const name of [{ en: null }, { en: "" }, { "zh-CN": "" }, { fr: null }, { "zh-CN": [] }]) {
    expect(
      updateRoleInputSchema.safeParse({ roleId, name, permissions: [], version: 0 }).success,
    ).toBe(false);
  }
  expect(updateRoleInputSchema.safeParse({ roleId, permissions: [], version: 0 }).success).toBe(
    false,
  );
  expect(
    createRoleInputSchema.safeParse({ key: "ab", nameEn: "Editor", permissions: [] }).success,
  ).toBe(false);
  expect(roleSearchConfig.keywordFields).toStrictEqual(["key", "name"]);
  expect(roleSearchConfig.offsetInput.safeParse({ sort: "name" }).success).toBe(false);
});

it("returns the deletion's version and undoes it with that version and the member errors", () => {
  const roleId = "019a17e4-3c4b-7000-8000-000000000001";
  expect(deleteRoleOutputSchema.parse({ roleId, version: 2 })).toStrictEqual({
    roleId,
    version: 2,
  });
  expect(deleteRoleOutputSchema.safeParse({ roleId }).success).toBe(false);
  expect(roleContract.delete["~orpc"].outputSchemas).toStrictEqual([deleteRoleOutputSchema]);
  const undo = roleContract.undoDelete["~orpc"];
  expect(undo.inputSchemas).toStrictEqual([deleteRoleOutputSchema]);
  expect(undo.outputSchemas).toStrictEqual([roleTargetSchema]);
  expect(Object.keys(undo.errorMap).sort()).toStrictEqual(
    [
      ...Object.keys(base["~orpc"].errorMap),
      "ROLE_STATE_CONFLICT",
      "USER_PROTECTED",
      "USER_STATE_CONFLICT",
      "EDIT_CONFLICT",
    ].sort(),
  );
});
