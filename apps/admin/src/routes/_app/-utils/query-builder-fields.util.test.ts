import { expect, it } from "vite-plus/test";

import { FILTER_FIELD_TYPES } from "@tenon/contracts";

import { createQueryBuilderFields } from "./query-builder-fields.util.ts";
const fields = {
  name: { type: FILTER_FIELD_TYPES.TEXT },
  amount: { type: FILTER_FIELD_TYPES.NUMBER },
  date: { type: FILTER_FIELD_TYPES.DATE },
  locale: { type: FILTER_FIELD_TYPES.ENUM, values: ["en", "zh-CN"] },
  enabled: { type: FILTER_FIELD_TYPES.BOOLEAN },
  note: { type: FILTER_FIELD_TYPES.TEXT, nullable: true },
} as const;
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
