import { expect, it } from "vite-plus/test";

import * as contracts from "./index.ts";
import { getUserOperationRejection } from "./modules/user/utils/user-operations.util.ts";

it("exports the user-management interfaces for API and Admin consumers", () => {
  expect(contracts.getAllowedUserOperations).toBeTypeOf("function");
  expect(contracts.getUserOperationRejection).toBe(getUserOperationRejection);
  expect(contracts.userSearchConfig.item).toBe(contracts.userSchema);
  expect(contracts.orpcContract.user.list["~orpc"].inputSchemas).toStrictEqual([
    contracts.userSearchConfig.input,
  ]);
});

it("exports the cursor-only audit-log list for API and Admin consumers", () => {
  expect(contracts.auditLogSearchConfig.item).toBe(contracts.auditLogSchema);
  expect(contracts.orpcContract.auditLog.list["~orpc"].inputSchemas).toStrictEqual([
    contracts.auditLogSearchConfig.cursorInput,
  ]);
  expect(contracts.AUDIT_TARGET_TYPES).toStrictEqual(["user", "role"]);
});
