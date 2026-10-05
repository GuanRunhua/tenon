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
});

const USER_ERROR_STATUSES = [
  { code: "USER_PROTECTED", status: 403 },
  { code: "USER_STATE_CONFLICT", status: 409 },
  { code: "EMAIL_TAKEN", status: 409 },
  { code: "EMAIL_BELONGS_TO_DELETED_USER", status: 409 },
  { code: "SETUP_EMAIL_UNAVAILABLE", status: 409 },
];

it("retains five user status cases", () => {
  expect(USER_ERROR_STATUSES).toHaveLength(5);
});

it.each(USER_ERROR_STATUSES)("maps $code to HTTP $status", ({ code, status }) => {
  expect(ERROR_STATUS_MAP).toHaveProperty(code, status);
});
