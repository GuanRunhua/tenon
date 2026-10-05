import { expect, it } from "vite-plus/test";

import * as contracts from "./index.ts";

it("exports the user-management interfaces for API and Admin consumers", () => {
  expect(contracts.getAllowedUserOperations).toBeTypeOf("function");
  expect(contracts.userListDefinition.item).toBe(contracts.userSchema);
  expect(contracts.orpcContract.user.list["~orpc"].inputSchemas).toStrictEqual([
    contracts.userListDefinition.input,
  ]);
});
