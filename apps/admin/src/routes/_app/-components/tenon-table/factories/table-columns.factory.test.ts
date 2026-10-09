import { createColumnHelper } from "@tanstack/react-table";
import { expect, expectTypeOf, it } from "vite-plus/test";
import { z } from "zod";

import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import type { TENON_TABLE_FEATURES } from "../constants/tenon-table.constants.ts";
import { createTableColumns } from "./table-columns.factory.ts";

const CONFIG = createSearchConfig({
  item: z.object({
    id: z.string(),
    name: z.string(),
    status: z.enum(["ready", "queued"]).nullable(),
    amount: z.string(),
    currency: z.string(),
    age: z.number(),
    createdAt: z.string(),
  }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true },
    status: { valueType: VALUE_TYPES.ENUM, search: true },
    amount: { valueType: VALUE_TYPES.MONEY },
    createdAt: { valueType: VALUE_TYPES.DATE_TIME, search: true },
  },
  defaultSort: "name",
});

it("generates schema-owned presentation and composes native display, group and function columns", () => {
  const columns = createTableColumns(CONFIG, {
    name: {
      header: "Name",
      cell: (info) => {
        expectTypeOf(info.getValue()).toEqualTypeOf<string>();
        expectTypeOf(info.row.original.age).toEqualTypeOf<number>();
        return info.getValue();
      },
    },
    status: {
      header: "Status",
      enumOptions: {
        ready: { label: "common:actions.done" },
        queued: { label: "common:lists.loading" },
      },
      meta: { search: { quickFilter: false } },
    },
    amount: {
      header: "Amount",
      currency: (row) => {
        expectTypeOf(row.currency).toEqualTypeOf<string>();
        return row.currency;
      },
      unit: "minor",
    },
    age: {
      header: "Age",
      cell: (info) => {
        expectTypeOf(info.getValue()).toEqualTypeOf<number>();
        return String(info.getValue());
      },
    },
    createdAt: { header: "Created", timeZone: "UTC" },
  });
  const helper = createColumnHelper<typeof TENON_TABLE_FEATURES, z.output<typeof CONFIG.item>>();
  const combined = helper.columns([
    ...columns,
    helper.display({ id: "actions" }),
    helper.group({ id: "identity", columns: helper.columns([helper.accessor("id", {})]) }),
    helper.accessor((row) => row.currency, { id: "currency" }),
  ]);
  expectTypeOf(columns).not.toBeAny();
  expect(combined.map((column) => column.id)).toStrictEqual([
    "name",
    "status",
    "amount",
    "age",
    "createdAt",
    "actions",
    "identity",
    "currency",
  ]);
  expect(columns[1]?.meta).toStrictEqual({
    search: { quickFilter: false },
    valueType: {
      type: VALUE_TYPES.ENUM,
      options: {
        ready: { label: "common:actions.done" },
        queued: { label: "common:lists.loading" },
      },
    },
  });
  expect(columns[4]?.meta?.valueType).toStrictEqual({
    type: VALUE_TYPES.DATE_TIME,
    timeZone: "UTC",
  });
  expect(columns[3]?.meta?.valueType).toBe(VALUE_TYPES.TEXT);
});
