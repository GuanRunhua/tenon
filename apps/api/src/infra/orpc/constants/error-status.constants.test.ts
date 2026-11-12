import { walkProcedureContractsSync } from "@orpc/server";
import { expect, it } from "vite-plus/test";

import { ERROR_STATUS_MAP } from "#/infra/orpc/constants/error-status.constants.ts";
import { orpcContract } from "@tenon/contracts";

it("maps every error code the contract declares to an HTTP error status", () => {
  const codes = new Set<string>();
  walkProcedureContractsSync(orpcContract, (procedure) => {
    for (const code of Object.keys(procedure["~orpc"].errorMap)) {
      codes.add(code);
    }
  });
  expect(codes.size).toBeGreaterThan(0);
  expect([...codes].filter((code) => !Object.hasOwn(ERROR_STATUS_MAP, code))).toStrictEqual([]);
  expect(Object.values(ERROR_STATUS_MAP).every((status) => status >= 400)).toBe(true);
  expect(ERROR_STATUS_MAP.EMAIL_DELIVERY_FAILED).toBe(502);
  expect(ERROR_STATUS_MAP.EDIT_CONFLICT).toBe(409);
});
