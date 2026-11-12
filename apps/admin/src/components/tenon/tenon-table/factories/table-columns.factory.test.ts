import { createColumnHelper } from "@tanstack/react-table";
import { expect, expectTypeOf, it } from "vite-plus/test";
import { z } from "zod";

import { createSearchConfig, roleSearchConfig, VALUE_TYPES } from "@tenon/contracts";
import type { LocalizedText } from "@tenon/contracts/schemas";

import type { TENON_TABLE_FEATURES } from "../constants/tenon-table.constants.ts";
import { getTableSettingsDefaults, reconcileTableSettings } from "../utils/table-settings.util.ts";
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
    enabled: z.boolean(),
    verified: z.boolean(),
  }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true },
    status: { valueType: VALUE_TYPES.ENUM, search: true },
    amount: { valueType: VALUE_TYPES.MONEY },
    createdAt: { valueType: VALUE_TYPES.DATE_TIME, search: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN },
    verified: { valueType: VALUE_TYPES.BOOLEAN },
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

it("passes relative dates and boolean options into the value type, keeping plain booleans short", () => {
  const verified = {
    true: { label: "common:actions.done", tone: "positive" },
    false: { label: "common:actions.cancel" },
  } as const;
  const columns = createTableColumns(CONFIG, {
    createdAt: { header: "Created", relative: { cutoffDays: 30 } },
    enabled: { header: "Enabled" },
    verified: { header: "Verified", booleanOptions: verified },
  });
  expect(columns.map((column) => column.meta?.valueType)).toStrictEqual([
    { type: VALUE_TYPES.DATE_TIME, relative: { cutoffDays: 30 } },
    VALUE_TYPES.BOOLEAN,
    { type: VALUE_TYPES.BOOLEAN, options: verified },
  ]);
  expect(columns.some((column) => "relative" in column || "booleanOptions" in column)).toBe(false);
});

it("keeps localized map inference and the raw accessor on the Role name column", () => {
  const columns = createTableColumns(roleSearchConfig, {
    name: {
      header: "Name",
      cell: (info) => {
        expectTypeOf(info.getValue()).toEqualTypeOf<LocalizedText>();
        expectTypeOf(info.row.original.name).toEqualTypeOf<LocalizedText>();
        return info.getValue().en;
      },
    },
  });
  expectTypeOf<(typeof roleSearchConfig.sort)[number]>().toEqualTypeOf<"key" | "createdAt">();
  expectTypeOf<z.input<typeof roleSearchConfig.offsetInput>>().not.toHaveProperty("name");
  expectTypeOf<z.input<typeof roleSearchConfig.offsetInput>>().not.toHaveProperty("nameEn");
  expectTypeOf<z.input<typeof roleSearchConfig.offsetInput>>().not.toHaveProperty("locale");
  const column = columns[0];
  if (!column || !("accessorFn" in column)) {
    throw new Error("Expected generated accessor");
  }
  expect(column.id).toBe("name");
  expect("accessorKey" in column && column.accessorKey).toBe("name");
  expect(column.meta?.valueType).toBe(VALUE_TYPES.TEXT);
  const row = roleSearchConfig.item.parse({
    id: "019a17e4-3c4b-7000-8000-000000000010",
    key: "editor",
    name: { en: "Editor", "zh-CN": "编辑" },
    status: "active",
    permissions: [],
    memberCount: 0,
    createdAt: "2026-10-01T00:00:00Z",
    version: 0,
  });
  expect(column.accessorFn?.(row, 0)).toStrictEqual(row.name);
  const saved = {
    order: ["name"],
    hidden: ["name"],
    pinning: { start: ["name"], end: [] },
    sizes: { name: 333 },
    grow: { name: 0 },
    resized: ["name"],
    density: "compact",
    enableColumnResizing: false,
  };
  const settings = reconcileTableSettings(getTableSettingsDefaults(columns), saved);
  expect(settings).toMatchObject(saved);
  expect(roleSearchConfig.search).toStrictEqual(["key", "name"]);
  expect(roleSearchConfig.filters).not.toHaveProperty("name");
});
