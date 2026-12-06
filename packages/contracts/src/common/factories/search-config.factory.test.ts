import { expect, expectTypeOf, it } from "vite-plus/test";
import { z } from "zod";

import { VALUE_TYPES } from "#/common/constants/list-query.constants.ts";
import { localizedTextSchema } from "#/common/schemas/localized-text.schema.ts";
import type { SearchFields, SearchCapabilityKey } from "#/common/types/list-query.types.ts";
import { toValidationIssues } from "@tenon/exceptions";

import { createSearchConfig } from "./search-config.factory.ts";

const item = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
  status: z.enum(["active", "disabled"]),
  createdAt: z.iso.datetime({ offset: true }),
  count: z.number().default(5),
  enabled: z.boolean().nullable(),
});
const declaration = {
  item,
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, keyword: true, filter: true, sort: true },
    email: { valueType: VALUE_TYPES.TEXT, keyword: true, filter: true },
    status: { valueType: VALUE_TYPES.ENUM, filter: true },
    createdAt: { valueType: VALUE_TYPES.DATE_TIME, filter: true, sort: true },
    count: { valueType: VALUE_TYPES.NUMBER, filter: true },
    enabled: { valueType: VALUE_TYPES.BOOLEAN, filter: true },
  },
  defaultSort: "-createdAt",
} as const;

it("derives field capabilities and mode schemas from the row-owned declaration", () => {
  const config = createSearchConfig(declaration);
  expect(config.keywordFields).toStrictEqual(["name", "email"]);
  expect(config.sort).toStrictEqual(["name", "createdAt"]);
  expect(config.filters.status.values).toStrictEqual(["active", "disabled"]);
  expect(config.filters.enabled.nullable).toBe(true);
  expect(config.input.parse({})).toStrictEqual({
    pagination: "offset",
    page: 1,
    pageSize: 20,
    sort: "-createdAt",
  });
  expect(config.input.parse({ pagination: "offset" })).toStrictEqual(config.input.parse({}));
  expect(config.input.parse({ pagination: "cursor" })).toStrictEqual({
    pagination: "cursor",
    pageSize: 20,
    sort: "-createdAt",
  });
  expectTypeOf(config.fields.name.valueType).toEqualTypeOf<"text">();
  expectTypeOf<z.output<typeof config.input>["sort"]>().toEqualTypeOf<
    "name" | "-name" | "createdAt" | "-createdAt"
  >();
  expectTypeOf<z.output<typeof config.output>["items"][number]>().toEqualTypeOf<
    z.output<typeof item>
  >();
});

it("uses query validation independently of row defaults, email and null rules", () => {
  const config = createSearchConfig(declaration);
  expect(config.input.parse({}).filter).toBeUndefined();
  const filter = {
    combinator: "and",
    rules: [
      { field: "email", operator: "contains", value: "@example" },
      { field: "enabled", operator: "null" },
      { field: "count", operator: "=", value: 0 },
    ],
  };
  expect(config.input.parse({ filter }).filter).toStrictEqual(filter);
  expect(
    config.input.safeParse({
      filter: {
        combinator: "and",
        rules: [{ field: "status", operator: "in", value: ["unknown"] }],
      },
    }).success,
  ).toBe(false);
});

const invalidModes = [
  { after: "a" },
  { pagination: "offset", before: "b" },
  { pagination: "cursor", page: 1 },
  { pagination: "cursor", after: "a", before: "b" },
  { pagination: "other" },
];
it("retains five invalid pagination combinations", () => {
  expect(invalidModes).toHaveLength(5);
});
it.each(invalidModes)("rejects mixed/unknown mode keys before parsing %j", (input) => {
  expect(createSearchConfig(declaration).input.safeParse(input).success).toBe(false);
});
it("retains exact paths for malformed filter values and later duplicate cursor keys", () => {
  const config = createSearchConfig(declaration);
  const result = config.input.safeParse({
    filter: {
      combinator: "and",
      rules: [{ field: "createdAt", operator: ">", value: "0000-01-01T00:00:00Z" }],
    },
  });
  expect(toValidationIssues(result.error?.issues ?? [])).toStrictEqual([
    { path: ["filter", "rules", 0, "value"], code: "INVALID_VALUE" },
  ]);
  const anchors = config.input.safeParse({ pagination: "cursor", before: "b", after: "a" });
  expect(toValidationIssues(anchors.error?.issues ?? [])).toStrictEqual([
    { path: ["after"], code: "INVALID_VALUE" },
  ]);
});
it("discovers supported enum wrappers/refinements and rejects unsupported enumeration", () => {
  const base = z.enum(["active", "disabled"]);
  const supported = [
    base,
    base.optional(),
    base.nullable(),
    base.nullish(),
    base.readonly(),
    base.default("active"),
    base.prefault("active"),
    base.brand<"Status">(),
  ];
  expect(supported).toHaveLength(8);
  for (const status of supported) {
    expect(
      createSearchConfig({ ...declaration, item: item.extend({ status }) }).filters.status.values,
    ).toStrictEqual(["active", "disabled"]);
  }
  expect(
    createSearchConfig({
      ...declaration,
      item: item.extend({ status: base.refine((value) => value === "active") }),
    }).filters.status.values,
  ).toStrictEqual(["active"]);
  expect(() =>
    createSearchConfig({ ...declaration, item: item.extend({ status: base.catch("active") }) }),
  ).toThrow("Unsupported enum");
  expect(() =>
    createSearchConfig({
      ...declaration,
      item: item.extend({ status: base.transform((value) => value.toUpperCase()) }),
    }),
  ).toThrow("Unsupported enum");
  expect(() =>
    createSearchConfig({
      ...declaration,
      item: item.extend({ status: base.refine(async () => true) }),
    }),
  ).toThrow("Unsupported async enum refinement");
});
it("rejects reserved and generated date-key collisions at declaration creation", () => {
  expect(() =>
    createSearchConfig({
      item: item.extend({ "createdAt.from": z.string() }),
      fields: {
        ...declaration.fields,
        "createdAt.from": { valueType: VALUE_TYPES.TEXT, filter: true },
      },
      defaultSort: "name",
    }),
  ).toThrow("collision");
});

it("retains date-only and money presentation with existing timestamp and raw numeric queries", () => {
  const config = createSearchConfig({
    item: z.object({
      id: z.uuid(),
      createdAt: z.iso.datetime({ offset: true }),
      amount: z.string(),
    }),
    fields: {
      createdAt: { valueType: VALUE_TYPES.DATE, filter: true, sort: true },
      amount: { valueType: VALUE_TYPES.MONEY, filter: true },
    },
    defaultSort: "createdAt",
  });
  expectTypeOf(config.filters.createdAt.type).toEqualTypeOf<"dateTime">();
  expectTypeOf(config.filters.amount.type).toEqualTypeOf<"number">();
  expect(config.filters).toStrictEqual({
    createdAt: { type: "dateTime" },
    amount: { type: "number" },
  });
  expect(
    config.input.parse({
      filter: {
        combinator: "and",
        rules: [
          { field: "createdAt", operator: ">=", value: "2026-10-04T00:00:00.000001Z" },
          { field: "amount", operator: "=", value: 12.5 },
        ],
      },
    }).filter?.rules,
  ).toHaveLength(2);
});

const correctedInputs = [
  { input: { page: -2, pageSize: 101 }, page: 1, pageSize: 100 },
  { input: { page: 0, pageSize: -1 }, page: 1, pageSize: 1 },
  { input: { page: 999, pageSize: 50 }, page: 999, pageSize: 50 },
];
it("retains three offset correction boundaries", () => {
  expect(correctedInputs).toHaveLength(3);
});
it.each(correctedInputs)("normalizes bounds for $input", ({ input, page, pageSize }) => {
  expect(createSearchConfig(declaration).input.parse(input)).toStrictEqual({
    pagination: "offset",
    page,
    pageSize,
    sort: "-createdAt",
  });
});
it("retains independent keyword constraints, defaults and opaque cursor positions", () => {
  const config = createSearchConfig({ ...declaration, defaultPageSize: 50 });
  expect(config.input.parse({ q: " \t " }).q).toBeUndefined();
  expect(config.input.parse({ q: "x".repeat(100) }).q).toBe("x".repeat(100));
  expect(config.input.safeParse({ q: "x".repeat(101) }).success).toBe(false);
  expect(config.input.safeParse({ page: 1.5 }).success).toBe(false);
  expect(config.input.safeParse({ pageSize: "20" }).success).toBe(false);
  expect(config.input.parse({}).pageSize).toBe(50);
  expect(config.cursorInput.parse({ pagination: "cursor", after: "x".repeat(2000) }).after).toBe(
    "x".repeat(2000),
  );
  expect(
    config.cursorInput.safeParse({ pagination: "cursor", after: "a", before: "b" }).success,
  ).toBe(false);
  expect(config.input.parse({ unrelated: "stripped" })).not.toHaveProperty("unrelated");
});

it("enables value-only localized keywords without filter or sort capabilities", () => {
  const item = z.object({ id: z.uuid(), key: z.string(), name: localizedTextSchema });
  const fields = {
    key: { valueType: "text", keyword: true, sort: true },
    name: { valueType: "text", keyword: "localizedText" },
  } as const;
  const config = createSearchConfig({ item, fields, defaultSort: "key" });
  expect(config.keywordFields).toStrictEqual(["key", "name"]);
  expect(config.filters).toStrictEqual({});
  expect(config.sort).toStrictEqual(["key"]);
  expectTypeOf<SearchCapabilityKey<typeof fields, "keyword">>().toEqualTypeOf<"key" | "name">();
  expectTypeOf<z.output<typeof config.input>["sort"]>().toEqualTypeOf<"key" | "-key">();
  expectTypeOf<z.output<typeof config.output>["items"][number]["name"]>().toEqualTypeOf<{
    en: string;
    "zh-CN"?: string;
  }>();
  const valid: SearchFields<typeof item> = fields;
  const badBoolean: SearchFields<typeof item> = {
    // @ts-expect-error Map keywords require the explicit localized-text mode.
    name: { valueType: "text", keyword: true },
  };
  const badSort: SearchFields<typeof item> = {
    // @ts-expect-error Localized maps do not enable sorting.
    name: { valueType: "text", keyword: "localizedText", sort: true },
  };
  const badSearch: SearchFields<typeof item> = {
    // @ts-expect-error Localized maps do not enable scalar filters.
    name: { valueType: "text", keyword: "localizedText", filter: true },
  };
  const incompatible = z.object({
    id: z.uuid(),
    name: z.object({ en: z.string(), nested: z.object({ value: z.string() }) }),
  });
  const badNested: SearchFields<typeof incompatible> = {
    // @ts-expect-error A nested property makes a map ineligible.
    name: { valueType: "text", keyword: "localizedText" },
  };
  void valid;
  void badBoolean;
  void badSort;
  void badSearch;
  void badNested;
});

it("rejects untyped incompatible localized declarations before exposing query metadata", () => {
  const shapes = [
    z.object({ en: z.string().optional() }),
    z.object({ en: z.number() }),
    z.object({ en: z.string(), nested: z.object({ text: z.string() }) }),
    z.array(z.string()),
    z.object({ en: z.string() }).catchall(z.number()),
    z.looseObject({ en: z.string() }),
  ];
  expect(shapes).toHaveLength(6);
  for (const name of shapes) {
    expect(() =>
      Reflect.apply(createSearchConfig, undefined, [
        {
          item: z.object({ id: z.uuid(), key: z.string(), name }),
          fields: {
            key: { valueType: "text", sort: true },
            name: { valueType: "text", keyword: "localizedText" },
          },
          defaultSort: "key",
        },
      ]),
    ).toThrow("Invalid localized-text keyword field: name");
  }
  for (const claims of [{ sort: true }, { filter: true }, { valueType: "enum" }]) {
    expect(() =>
      Reflect.apply(createSearchConfig, undefined, [
        {
          item: z.object({ id: z.uuid(), key: z.string(), name: localizedTextSchema }),
          fields: {
            key: { valueType: "text", sort: true },
            name: { valueType: "text", keyword: "localizedText", ...claims },
          },
          defaultSort: "key",
        },
      ]),
    ).toThrow("Invalid localized-text keyword field: name");
  }
});

it("keeps flat string catchall maps eligible for localized keywords", () => {
  const config = createSearchConfig({
    item: z.object({
      id: z.uuid(),
      key: z.string(),
      name: z.object({ en: z.string() }).catchall(z.string()),
    }),
    fields: {
      key: { valueType: "text", sort: true },
      name: { valueType: "text", keyword: "localizedText" },
    },
    defaultSort: "key",
  });
  expect(config.keywordFields).toStrictEqual(["name"]);
});

it("accepts reference filters only on UUID fields without keyword or sort", () => {
  const referenceItem = z.object({
    id: z.uuid(),
    actorId: z.uuid(),
    targetId: z.uuid().nullable(),
    name: z.string(),
    count: z.number(),
  });
  const config = createSearchConfig({
    item: referenceItem,
    fields: {
      actorId: { valueType: VALUE_TYPES.REFERENCE, filter: true },
      targetId: { valueType: VALUE_TYPES.REFERENCE, filter: true },
      name: { valueType: VALUE_TYPES.TEXT, sort: true },
    },
    defaultSort: "name",
  });
  expect(config.filters).toStrictEqual({
    actorId: { type: "reference" },
    targetId: { type: "reference", nullable: true },
  });
  expect(config.keywordFields).toStrictEqual([]);
  expectTypeOf(config.filters.actorId.type).toEqualTypeOf<"reference">();
  const filter = {
    combinator: "and",
    rules: [
      { field: "actorId", operator: "notIn", value: [crypto.randomUUID()] },
      { field: "targetId", operator: "null" },
    ],
  };
  expect(config.cursorInput.parse({ pagination: "cursor", filter }).filter).toStrictEqual(filter);
  expect(
    config.input.safeParse({
      filter: { combinator: "and", rules: [{ field: "actorId", operator: "null" }] },
    }).success,
  ).toBe(false);
  const badSort: SearchFields<typeof referenceItem> = {
    // @ts-expect-error References are never sort keys.
    actorId: { valueType: VALUE_TYPES.REFERENCE, filter: true, sort: true },
  };
  const badKeyword: SearchFields<typeof referenceItem> = {
    // @ts-expect-error References are never keyword fields.
    actorId: { valueType: VALUE_TYPES.REFERENCE, keyword: true },
  };
  const badNumber: SearchFields<typeof referenceItem> = {
    // @ts-expect-error References name rows by string identifiers.
    count: { valueType: VALUE_TYPES.REFERENCE, filter: true },
  };
  void badSort;
  void badKeyword;
  void badNumber;
});

it("rejects untyped reference declarations on non-UUID fields or with keyword and sort claims", () => {
  const declarations = [
    { actorId: z.string(), claims: {} },
    { actorId: z.email(), claims: {} },
    { actorId: z.enum(["a", "b"]), claims: {} },
    { actorId: z.uuid(), claims: { sort: true } },
    { actorId: z.uuid(), claims: { keyword: true } },
  ];
  expect(declarations).toHaveLength(5);
  for (const { actorId, claims } of declarations) {
    expect(() =>
      Reflect.apply(createSearchConfig, undefined, [
        {
          item: z.object({ id: z.uuid(), key: z.string(), actorId }),
          fields: {
            key: { valueType: VALUE_TYPES.TEXT, sort: true },
            actorId: { valueType: VALUE_TYPES.REFERENCE, filter: true, ...claims },
          },
          defaultSort: "key",
        },
      ]),
    ).toThrow("Invalid reference field: actorId");
  }
  for (const actorId of [z.uuid().optional(), z.uuid().nullish().readonly(), z.uuidv7()]) {
    expect(
      createSearchConfig({
        item: z.object({ id: z.uuid(), actorId }),
        fields: {
          id: { valueType: VALUE_TYPES.TEXT, sort: true },
          actorId: { valueType: VALUE_TYPES.REFERENCE, filter: true },
        },
        defaultSort: "id",
      }).filters.actorId.type,
    ).toBe(VALUE_TYPES.REFERENCE);
  }
});
