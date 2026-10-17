import { expect, expectTypeOf, it } from "vite-plus/test";

import { getAuditLogListQueryOptions } from "#/lib/apis/audit-log/get-audit-log-list.api.ts";
import { getUserListQueryOptions } from "#/lib/apis/user/get-user-list.api.ts";
import { auditLogSearchConfig, userSearchConfig } from "@tenon/contracts";

import { defineTableConfig } from "./table-config.factory.ts";

it("fixes an omitted mode to offset and builds the URL schema for the declared mode", () => {
  const users = defineTableConfig(userSearchConfig, { queryOptions: getUserListQueryOptions });
  expect(users.pagination).toBe("offset");
  expectTypeOf(users.pagination).toEqualTypeOf<"offset">();
  expect(users.searchSchema.parse({ page: 2, after: "anchor" })).toStrictEqual({ page: 2 });
  expect(users.queryOptions).toBe(getUserListQueryOptions);
  const logs = defineTableConfig(auditLogSearchConfig, {
    pagination: "cursor",
    queryOptions: getAuditLogListQueryOptions,
  });
  expect(logs.pagination).toBe("cursor");
  expectTypeOf(logs.pagination).toEqualTypeOf<"cursor">();
  expect(logs.searchSchema.parse({ page: 2, after: "anchor" })).toStrictEqual({
    after: "anchor",
  });
});

it("rejects query options for a different pagination mode at compile time", () => {
  // A compiler probe only; the mismatched binding is never used.
  function defineMismatched() {
    // @ts-expect-error The cursor-only log API cannot back an offset list.
    return defineTableConfig(auditLogSearchConfig, { queryOptions: getAuditLogListQueryOptions });
  }
  expectTypeOf(defineMismatched).toBeFunction();
});
