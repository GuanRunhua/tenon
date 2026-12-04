import { expect, it, vi } from "vite-plus/test";

vi.mock("@orpc/contract", () => {
  throw new Error("A pure permissions/policies subpath loaded @orpc/contract");
});

it("exports module policies and permissions without loading a transport runtime", async () => {
  const policies = await import("./index.ts");
  const permissions = await import("#/permissions/index.ts");
  expect(Object.keys(policies).sort()).toStrictEqual([
    "ACCOUNT_POLICIES",
    "AUDIT_LOG_POLICIES",
    "EMAIL_POLICIES",
    "ROLE_POLICIES",
    "USER_POLICIES",
    "accessPolicySchema",
  ]);
  expect(Object.keys(permissions).sort()).toStrictEqual([
    "AUTHORIZATION",
    "PERMISSION",
    "PERMISSIONS",
    "defineAbilityFor",
    "hasPermission",
    "isAuthorized",
  ]);
  expect(policies.USER_POLICIES.create).toStrictEqual({
    authorization: permissions.PERMISSION.USER.CREATE,
  });
  expect(policies.AUDIT_LOG_POLICIES).toStrictEqual({
    list: { authorization: permissions.PERMISSION.AUDIT_LOG.READ },
    getTarget: { authorization: permissions.PERMISSION.AUDIT_LOG.READ },
  });
  expect(policies.EMAIL_POLICIES).toStrictEqual({
    listMessages: { authorization: permissions.PERMISSION.EMAIL.READ },
    listTemplates: { authorization: permissions.PERMISSION.EMAIL.READ },
    getTemplate: { authorization: permissions.PERMISSION.EMAIL.READ },
    getTemplateContent: { authorization: permissions.PERMISSION.EMAIL.READ },
    sendTestEmail: { authorization: permissions.AUTHORIZATION.SUPER_ADMIN },
  });
});
