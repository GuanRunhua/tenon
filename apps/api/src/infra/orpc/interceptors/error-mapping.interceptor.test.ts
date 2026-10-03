import { walkProcedureContractsSync } from "@orpc/server";
import { expect, it } from "vitest";

import { orpcContract } from "@tenon/contracts";

import { RPC_ERROR_STATUS_MAP } from "./error-mapping.interceptor.ts";

it("maps every error code the contract declares to an HTTP error status", () => {
  const codes = new Set<string>();
  walkProcedureContractsSync(orpcContract, (procedure) => {
    for (const code of Object.keys(procedure["~orpc"].errorMap)) {
      codes.add(code);
    }
  });
  expect(codes.size).toBeGreaterThan(0);
  expect([...codes].filter((code) => !Object.hasOwn(RPC_ERROR_STATUS_MAP, code))).toStrictEqual([]);
  expect(Object.values(RPC_ERROR_STATUS_MAP).every((status) => status >= 400)).toBe(true);
});
