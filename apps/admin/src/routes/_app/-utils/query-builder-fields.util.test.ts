import { expect, it } from "vite-plus/test";
import { z } from "zod";

import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import { createQueryBuilderFields } from "./query-builder-fields.util.ts";
const config = createSearchConfig({
  item: z.object({
    id: z.uuid(),
    name: z.string(),
    amount: z.string(),
    date: z.iso.datetime({ offset: true }),
    locale: z.enum(["en", "zh-CN"]),
    enabled: z.boolean(),
    note: z.string().nullable(),
    hidden: z.string(),
  }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, search: true, sort: true },
    amount: { valueType: VALUE_TYPES.MONEY, search: true },
    date: { valueType: VALUE_TYPES.DATE, search: true },
    locale: { valueType: VALUE_TYPES.ENUM, search: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, search: true },
    note: { valueType: VALUE_TYPES.TEXT, search: true },
    hidden: { valueType: VALUE_TYPES.TEXT },
  },
  defaultSort: "name",
});
const fields = config.filters;
it("derives every scalar operator, nullable operators, enum options and date editors", () => {
  const result = createQueryBuilderFields(
    fields,
    {
      name: { label: "Name" },
      amount: { label: "Amount" },
      date: { label: "Date" },
      locale: { label: "Language", values: { en: "English", "zh-CN": "Chinese" } },
      enabled: { label: "Enabled", values: { true: "Yes", false: "No" } },
      note: { label: "Note" },
    },
    (operator) => `op ${operator}`,
  );
  expect(result).toHaveLength(6);
  expect(result.map((field) => field.operators)).toStrictEqual([
    ["contains", "doesNotContain", "=", "!=", "beginsWith", "endsWith"].map((name) => ({
      name,
      label: `op ${name}`,
    })),
    ["=", "!=", "<", "<=", ">", ">=", "between"].map((name) => ({ name, label: `op ${name}` })),
    ["<", "<=", ">", ">=", "between"].map((name) => ({ name, label: `op ${name}` })),
    ["=", "!=", "in", "notIn"].map((name) => ({ name, label: `op ${name}` })),
    [{ name: "=", label: "op =" }],
    ["contains", "doesNotContain", "=", "!=", "beginsWith", "endsWith", "null", "notNull"].map(
      (name) => ({ name, label: `op ${name}` }),
    ),
  ]);
  expect(result[2]?.inputType).toBe("date");
  expect(result[3]?.values).toStrictEqual([
    { name: "en", label: "English" },
    { name: "zh-CN", label: "Chinese" },
  ]);
  expect(result[3]?.valueEditorType).toBeTypeOf("function");
  expect(result[4]?.values).toStrictEqual([
    { name: "true", label: "Yes" },
    { name: "false", label: "No" },
  ]);
});

it("keeps field capability and schema choices authoritative even when labels contain extra values", () => {
  const result = createQueryBuilderFields(
    config.filters,
    {
      name: { label: "Name" },
      amount: { label: "Amount" },
      date: { label: "Date" },
      locale: {
        label: "Language",
        values: { en: "English", "zh-CN": "Chinese", hidden: "Not a legal option" },
      },
      enabled: { label: "Enabled" },
      note: { label: "Note" },
    },
    (operator) => operator,
  );
  expect(result.map((field) => field.name)).toStrictEqual([
    "name",
    "amount",
    "date",
    "locale",
    "enabled",
    "note",
  ]);
  expect(result.find((field) => field.name === "locale")?.values).toStrictEqual([
    { name: "en", label: "English" },
    { name: "zh-CN", label: "Chinese" },
  ]);
  expect(result.some((field) => field.name === "hidden")).toBe(false);
});

it("offers reference membership only, edited as a set without static choices", () => {
  const referenceConfig = createSearchConfig({
    item: z.object({
      id: z.uuid(),
      name: z.string(),
      actorId: z.uuid(),
      targetId: z.uuid().nullable(),
    }),
    fields: {
      name: { valueType: VALUE_TYPES.TEXT, sort: true },
      actorId: { valueType: VALUE_TYPES.REFERENCE, search: true },
      targetId: { valueType: VALUE_TYPES.REFERENCE, search: true },
    },
    defaultSort: "name",
  });
  const result = createQueryBuilderFields(
    referenceConfig.filters,
    { actorId: { label: "Actor" }, targetId: { label: "Target" } },
    (operator) => operator,
  );
  expect(
    result.map(({ name, operators, inputType, valueEditorType, values }) => ({
      name,
      operators,
      inputType,
      valueEditorType,
      values,
    })),
  ).toStrictEqual([
    {
      name: "actorId",
      operators: ["in", "notIn"].map((name) => ({ name, label: name })),
      inputType: "text",
      valueEditorType: "multiselect",
      values: undefined,
    },
    {
      name: "targetId",
      operators: ["in", "notIn", "null", "notNull"].map((name) => ({ name, label: name })),
      inputType: "text",
      valueEditorType: "multiselect",
      values: undefined,
    },
  ]);
  expect(result.map((field) => field.defaultValue)).toStrictEqual(["", ""]);
});
