import { expect, it } from "vite-plus/test";
import { z } from "zod";

import { editVersionSchema } from "#/common/schemas/edit-version.schema.ts";
import { getAccess } from "#/common/utils/access.util.ts";
import { getIdempotency } from "#/common/utils/idempotency.util.ts";
import { ACCOUNT_POLICIES } from "#/modules/account/constants/account-policies.constants.ts";
import { AUDIT_LOG_POLICIES } from "#/modules/audit-log/constants/audit-log-policies.constants.ts";
import { EMAIL_POLICIES } from "#/modules/email/constants/email-policies.constants.ts";
import { ROLE_POLICIES } from "#/modules/role/constants/role-policies.constants.ts";
import { USER_POLICIES } from "#/modules/user/constants/user-policies.constants.ts";
import { accessPolicySchema } from "#/policies/schemas/access-policy.schema.ts";
import type { AccessPolicy } from "#/policies/types/access-policy.types.ts";

import { accountContract } from "./modules/account/account.contract.ts";
import { auditLogContract } from "./modules/audit-log/audit-log.contract.ts";
import { emailContract } from "./modules/email/email.contract.ts";
import { roleContract } from "./modules/role/role.contract.ts";
import { userContract } from "./modules/user/user.contract.ts";
import { orpcContract } from "./orpc.contract.ts";

it("composes the account, user, role, audit-log and email modules", () => {
  expect(orpcContract).toStrictEqual({
    account: accountContract,
    user: userContract,
    role: roleContract,
    auditLog: auditLogContract,
    email: emailContract,
  });
});

it("requires idempotency keys only for the five designated writes", () => {
  const requiredOperations = Object.entries(orpcContract).flatMap(([module, procedures]) =>
    Object.entries(procedures)
      .filter(([, procedure]) => getIdempotency(procedure) === "required")
      .map(([operation]) => `${module}.${operation}`),
  );

  expect(requiredOperations.sort()).toStrictEqual([
    "email.sendTestEmail",
    "role.create",
    "user.create",
    "user.resetPassword",
    "user.sendWelcomeEmail",
  ]);
});

it("requires an edit version only for the three edit forms and the two undos", () => {
  const versionedOperations = Object.entries(orpcContract).flatMap(([module, procedures]) =>
    Object.entries(procedures)
      .filter(([, procedure]) => {
        const [input] = procedure["~orpc"].inputSchemas;
        return input instanceof z.ZodObject && input.shape.version === editVersionSchema;
      })
      .map(([operation]) => `${module}.${operation}`),
  );

  expect(versionedOperations.sort()).toStrictEqual([
    "role.undoDelete",
    "role.update",
    "user.setRoles",
    "user.undoDelete",
    "user.update",
  ]);
  expect(editVersionSchema.safeParse(0).success).toBe(true);
  for (const version of [-1, 1.5, "1", null]) {
    expect(editVersionSchema.safeParse(version).success).toBe(false);
  }
});

it("covers all forty-one operations with valid module policies and only two setup exceptions", () => {
  const policyModules: Record<string, Record<string, AccessPolicy>> = {
    account: ACCOUNT_POLICIES,
    user: USER_POLICIES,
    role: ROLE_POLICIES,
    auditLog: AUDIT_LOG_POLICIES,
    email: EMAIL_POLICIES,
  };
  const setupOperations: string[] = [];
  const publicOperations: string[] = [];
  let operationCount = 0;
  for (const [module, procedures] of Object.entries(orpcContract)) {
    const modulePolicies = policyModules[module];
    if (!modulePolicies) {
      throw new Error(`Missing policies for ${module}`);
    }
    expect(Object.keys(procedures)).toStrictEqual(Object.keys(modulePolicies));
    for (const [operation, procedure] of Object.entries(procedures)) {
      operationCount++;
      const policy = accessPolicySchema.parse(getAccess(procedure));
      expect(policy).toStrictEqual(modulePolicies[operation]);
      if (policy.public) {
        publicOperations.push(`${module}.${operation}`);
      } else if (policy.allowPendingPasswordSetup) {
        setupOperations.push(`${module}.${operation}`);
      }
    }
  }
  expect(operationCount).toBe(41);
  expect(publicOperations).toStrictEqual(["account.getSignInOptions"]);
  expect(setupOperations).toStrictEqual(["account.me", "account.completePasswordSetup"]);
});
