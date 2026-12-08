import { expectTypeOf, it } from "vite-plus/test";
import { z } from "zod";

import { getAuditLogListQueryOptions } from "#/lib/apis/audit-log/get-audit-log-list.api.ts";
import { usePaginatedQuery } from "#/lib/apis/hooks/use-paginated-query.ts";
import { getUserListQueryOptions } from "#/lib/apis/user/get-user-list.api.ts";
import {
  auditLogSearchConfig,
  createSearchConfig,
  userSearchConfig,
  VALUE_TYPES,
} from "@tenon/contracts";

import { defineTableConfig } from "../factories/table-config.factory.ts";
import { useTableSearch } from "./use-table-search.ts";

// The synthetic list's declaration, as the Browser Mode tests' harness declares it.
const DEFINITION = createSearchConfig({
  item: z.object({
    id: z.string(),
    title: z.string(),
    priority: z.number(),
    status: z.enum(["queued", "ready"]),
    enabled: z.boolean(),
    rank: z.number(),
    code: z.enum(["", "all", "kept"]),
    createdAt: z.string(),
  }),
  fields: {
    title: { valueType: VALUE_TYPES.TEXT, keyword: true, filter: true, sort: true },
    priority: { valueType: VALUE_TYPES.NUMBER, filter: true, sort: true },
    status: { valueType: VALUE_TYPES.ENUM, filter: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, filter: true },
    rank: { valueType: VALUE_TYPES.NUMBER, filter: true },
    code: { valueType: VALUE_TYPES.ENUM, filter: true },
    createdAt: { valueType: VALUE_TYPES.DATE_TIME, filter: true },
  },
  defaultSort: "title",
  defaultPageSize: 50,
});
// Type checks never run the read.
const BINDING = defineTableConfig(DEFINITION, {
  queryOptions: (input) => ({
    queryKey: ["records", DEFINITION.offsetInput.parse(input)],
    queryFn: async (): Promise<z.output<typeof DEFINITION.offsetOutput>> => {
      throw new Error("Not read in a type test");
    },
  }),
});
// Real list bindings exercise contract inference without importing route-owned instances.
const userTableConfig = defineTableConfig(userSearchConfig, {
  queryOptions: getUserListQueryOptions,
});
const auditLogTableConfig = defineTableConfig(auditLogSearchConfig, {
  pagination: "cursor",
  queryOptions: getAuditLogListQueryOptions,
});

it("retains real list inference and accepts only a binding with its own scope", () => {
  // Compile actual hook consumers without adding test-only production props or alternative declarations.
  function useTypedConsumers() {
    const synthetic = useTableSearch(BINDING);
    expectTypeOf(synthetic.pagination).toEqualTypeOf<"offset">();
    const users = useTableSearch(userTableConfig, {
      scope: { roleId: "019a17e4-3c4b-7000-8000-000000000010" },
    });
    expectTypeOf(users.input).toEqualTypeOf<z.output<typeof userSearchConfig.offsetInput>>();
    expectTypeOf(users.query.data).toEqualTypeOf<
      z.output<typeof userSearchConfig.offsetOutput> | undefined
    >();
    const logs = useTableSearch(auditLogTableConfig, { scope: { targetId: undefined } });
    expectTypeOf(logs.input).toEqualTypeOf<z.output<typeof auditLogSearchConfig.cursorInput>>();
    expectTypeOf(logs.pagination).toEqualTypeOf<"cursor">();
    // @ts-expect-error A raw contracts config has no fixed mode or query options.
    useTableSearch(DEFINITION);
    // @ts-expect-error The binding fixes the pagination mode.
    useTableSearch(BINDING, { pagination: "cursor" });
    // @ts-expect-error A scope cannot write list-owned search.
    useTableSearch(userTableConfig, { scope: { page: 2 } });
    // @ts-expect-error A scope belongs to its own list's request.
    useTableSearch(BINDING, { scope: { roleId: "019a17e4-3c4b-7000-8000-000000000010" } });
    // @ts-expect-error The controller discovers its rendering route rather than accepting it.
    useTableSearch(BINDING, { route: "records" });
    // @ts-expect-error Hooks are called by the consumer, never passed as values to this controller.
    useTableSearch(BINDING, usePaginatedQuery);
    // @ts-expect-error Undeclared quick values cannot be committed.
    void synthetic.setSearch({ status: "deleted" });
    // @ts-expect-error Sort keys come from the declaration.
    void synthetic.setSearch({ sort: "hidden" });
    const invalidRule = { field: "hidden", operator: ">=", value: 0 } as const;
    const invalidFilter = { combinator: "and" as const, rules: [invalidRule] };
    // @ts-expect-error Only declared field keys may enter the filter tree.
    void synthetic.setSearch({ filter: invalidFilter });
    // @ts-expect-error Private keyword ownership is absent from the public controller.
    void synthetic.keywordDraftScope;
    // @ts-expect-error Correction is wired inside the controller, not called by its consumers.
    void synthetic.correctPagination;
  }
  expectTypeOf(useTypedConsumers).toBeFunction();
});
