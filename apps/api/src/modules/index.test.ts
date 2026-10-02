import { walkProcedureContractsAsync } from "@orpc/server";
import { expect, it } from "vitest";

import { getAccess, PERMISSIONS } from "@tenon/contracts/permissions";

import { router } from "./index.ts";

it("declares a valid access level for every implemented procedure", async () => {
  let count = 0;
  await walkProcedureContractsAsync(router, (procedure) => {
    count += 1;
    expect(["public", "authenticated", ...PERMISSIONS]).toContain(getAccess(procedure));
  });
  expect(count).toBeGreaterThan(0);
});
