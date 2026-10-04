import { walkProcedureContractsAsync } from "@orpc/server";
import { expect, it } from "vite-plus/test";

import { getAccess, PERMISSIONS } from "@tenon/contracts/permissions";

import { orpcRouter } from "./orpc.router.ts";

it("declares a valid access level for every implemented procedure", async () => {
  let count = 0;
  await walkProcedureContractsAsync(orpcRouter, (procedure) => {
    count += 1;
    expect(["public", "signed-in", "authenticated", ...PERMISSIONS]).toContain(
      getAccess(procedure),
    );
  });
  expect(count).toBeGreaterThan(0);
});
