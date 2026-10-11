import { expect, it, vi } from "vite-plus/test";

vi.mock("@orpc/contract", () => {
  throw new Error("The schemas subpath loaded @orpc/contract");
});

it("exports form schemas and constants without loading @orpc/contract", async () => {
  const schemas = await import("./index.ts");

  expect(Object.keys(schemas).sort()).toStrictEqual(
    [
      "DEFAULT_BRAND_COLOR",
      "DEFAULT_LAYOUT_PREFERENCES",
      "DEFAULT_THEME_MODE",
      "PASSWORD_MAX_LENGTH",
      "PASSWORD_MIN_LENGTH",
      "USER_STATUSES",
      "USER_STATUS",
      "ROLE_STATUSES",
      "AUDIT_ACTIONS",
      "AUDIT_OUTCOMES",
      "AUDIT_TARGET_TYPES",
      "auditActionSchema",
      "auditDetailsSchema",
      "auditLogSchema",
      "auditOutcomeSchema",
      "auditReferencesSchema",
      "auditTargetSchema",
      "auditTargetTypeSchema",
      "addRoleMembersInputSchema",
      "createRoleInputSchema",
      "removeRoleMemberInputSchema",
      "roleKeySchema",
      "roleNameSchema",
      "roleNameMapSchema",
      "roleNamePatchSchema",
      "rolePermissionsSchema",
      "roleSchema",
      "roleStatusSchema",
      "roleSummarySchema",
      "roleTargetSchema",
      "setUserRolesInputSchema",
      "updateRoleInputSchema",
      "appearanceSchema",
      "brandColorSchema",
      "completePasswordSetupInputSchema",
      "createUserInputSchema",
      "layoutPreferencesSchema",
      "localeSchema",
      "localizedTextSchema",
      "localizedTextPatchSchema",
      "passwordSchema",
      "resetUserPasswordInputSchema",
      "themeModeSchema",
      "updateLocaleInputSchema",
      "updatePreferencesInputSchema",
      "updateUserInputSchema",
      "userNameSchema",
      "userSchema",
      "userStatusSchema",
      "userTargetSchema",
    ].sort(),
  );
});
