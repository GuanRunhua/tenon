import { and, eq, inArray, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import {
  bigint,
  json,
  jsonb,
  char,
  date,
  doublePrecision,
  numeric,
  pgEnum,
  pgTable,
  real,
  smallint,
  time,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import type { PgColumn } from "drizzle-orm/pg-core";
import { beforeAll, expect, expectTypeOf, it } from "vite-plus/test";
import { z } from "zod";

import { userPreferences } from "#/infra/db/schema/account.table.ts";
import { auditLogs } from "#/infra/db/schema/audit-log.table.ts";
import { users, rateLimits } from "#/infra/db/schema/auth.table.ts";
import { roles, userRoles } from "#/infra/db/schema/role.table.ts";
import { createTestRuntime } from "#test/runtime.ts";
import { createSearchConfig, VALUE_TYPES, localizedTextSchema } from "@tenon/contracts";
import type { FilterField } from "@tenon/contracts";
import { TenonValidationException } from "@tenon/exceptions";

import { createListQuery } from "./list-query.base.ts";
import type { ListColumns } from "./types/list-columns.types.ts";
import { createCursorCodec } from "./utils/cursor-codec.util.ts";

const fixtureIds = [
  "01910000-0000-7000-8000-000000000001",
  "01910000-0000-7000-8000-000000000002",
  "01910000-0000-7000-8000-000000000003",
  "01910000-0000-7000-8000-000000000004",
] as const;
const fixtures = [
  {
    id: fixtureIds[0],
    name: String.raw`ALpha%_\One`,
    image: "Alpha",
    emailVerified: true,
    createdAt: "2026-10-04T00:00:00.000001Z",
  },
  {
    id: fixtureIds[1],
    name: "Beta",
    image: "Beta",
    emailVerified: false,
    createdAt: "2026-10-04T00:00:00.000002Z",
  },
  {
    id: fixtureIds[2],
    name: "alpha other",
    image: null,
    emailVerified: true,
    createdAt: "2026-10-04T00:00:00.000002Z",
  },
  {
    id: fixtureIds[3],
    name: "Other",
    image: "Gamma",
    emailVerified: false,
    createdAt: "2026-10-04T00:00:00.000003Z",
  },
];
let runtime: ReturnType<typeof createTestRuntime>;
beforeAll(async () => {
  runtime = createTestRuntime();
  await runtime.db.insert(users).values(
    fixtures.map((item, index) => ({
      ...item,
      email: `${index === 1 ? "needle" : "other"}-${crypto.randomUUID()}@fixture.test`,
      createdAt: sql`${item.createdAt}::timestamptz`,
    })),
  );
  await runtime.db.insert(rateLimits).values(
    fixtureIds.map((id, index) => ({
      id,
      key: `${crypto.randomUUID()}-list`,
      count: index + 1,
      lastRequest: Date.now(),
    })),
  );
  await runtime.db.insert(userPreferences).values(
    fixtureIds.map(
      (id, index) =>
        ({
          id,
          userId: id,
          locale: index === 1 ? "zh-CN" : "en",
        }) satisfies typeof userPreferences.$inferInsert,
    ),
  );
  return () => runtime.pool.end();
});

const userDefinition = createSearchConfig({
  item: z.object({
    id: z.uuid(),
    name: z.string(),
    email: z.string(),
    image: z.string().nullable(),
    createdAt: z.iso.datetime({ offset: true }),
    emailVerified: z.boolean(),
  }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, keyword: true, filter: true, sort: true },
    email: { valueType: VALUE_TYPES.TEXT, keyword: true },
    image: { valueType: VALUE_TYPES.TEXT, filter: true },
    createdAt: { valueType: VALUE_TYPES.DATE, filter: true, sort: true },
    emailVerified: { valueType: VALUE_TYPES.BOOLEAN, filter: true, sort: true },
    id: { valueType: VALUE_TYPES.TEXT, sort: true },
  },
  defaultSort: "-createdAt",
});
const userColumns = (table: typeof users) => ({
  id: table.id,
  name: table.name,
  email: table.email,
  image: table.image,
  createdAt: table.createdAt,
  emailVerified: table.emailVerified,
});

// These declarations exercise installed Drizzle metadata only; no table or enum is created in PostgreSQL.
const metadataStatus = pgEnum("list_metadata_status", ["active", "disabled"]);
const metadataColumns = pgTable("list_metadata_columns", {
  json: json(),
  jsonb: jsonb(),
  varchar: varchar({ length: 80 }),
  char: char({ length: 8 }),
  nativeEnum: metadataStatus(),
  smallint: smallint(),
  bigint: bigint({ mode: "bigint" }),
  numeric: numeric({ precision: 12, scale: 3 }),
  numericNumber: numeric({ mode: "number" }),
  real: real(),
  double: doublePrecision(),
  zonedString: timestamp({ withTimezone: true, mode: "string" }).notNull(),
  naive: timestamp().notNull(),
  naiveString: timestamp({ mode: "string" }).notNull(),
  date: date(),
  time: time(),
});
const declarationItemSchema = z.object({ id: z.uuid(), candidate: z.string() });
type DeclarationCase = { name: string; column: PgColumn; search?: true; filter?: FilterField };

// The logical field deliberately differs from the physical column to verify actionable diagnostics.
function createMappedDeclaration({ column, search, filter }: DeclarationCase) {
  const fields = { id: { valueType: VALUE_TYPES.TEXT, sort: true } } as const;
  const text = createSearchConfig({
    item: declarationItemSchema,
    fields: {
      ...fields,
      candidate: { valueType: VALUE_TYPES.TEXT, keyword: search, filter: filter !== undefined },
    },
    defaultSort: "id",
  });
  const configs = {
    [VALUE_TYPES.TEXT]: text,
    [VALUE_TYPES.NUMBER]: createSearchConfig({
      item: z.object({ id: z.uuid(), candidate: z.number() }),
      fields: { ...fields, candidate: { valueType: VALUE_TYPES.NUMBER, filter: true } },
      defaultSort: "id",
    }),
    [VALUE_TYPES.DATE_TIME]: createSearchConfig({
      item: declarationItemSchema,
      fields: { ...fields, candidate: { valueType: VALUE_TYPES.DATE_TIME, filter: true } },
      defaultSort: "id",
    }),
    [VALUE_TYPES.ENUM]: createSearchConfig({
      item: z.object({
        id: z.uuid(),
        candidate: z.enum(filter?.type === VALUE_TYPES.ENUM ? filter.values : ["active"]),
      }),
      fields: { ...fields, candidate: { valueType: VALUE_TYPES.ENUM, filter: true } },
      defaultSort: "id",
    }),
    [VALUE_TYPES.BOOLEAN]: createSearchConfig({
      item: z.object({ id: z.uuid(), candidate: z.boolean() }),
      fields: { ...fields, candidate: { valueType: VALUE_TYPES.BOOLEAN, filter: true } },
      defaultSort: "id",
    }),
    [VALUE_TYPES.REFERENCE]: createSearchConfig({
      item: z.object({ id: z.uuid(), candidate: z.uuid().nullable() }),
      fields: { ...fields, candidate: { valueType: VALUE_TYPES.REFERENCE, filter: true } },
      defaultSort: "id",
    }),
  };
  const definition = filter ? configs[filter.type] : text;
  return createListQuery(definition, users, (table) => ({ id: table.id, candidate: column }));
}

const invalidDeclarations: DeclarationCase[] = [
  { name: "timestamp search", column: users.createdAt, search: true },
  { name: "UUID search", column: users.id, search: true },
  { name: "boolean search", column: users.emailVerified, search: true },
  { name: "number search", column: rateLimits.count, search: true },
  { name: "native enum search", column: metadataColumns.nativeEnum, search: true },
  { name: "time search", column: metadataColumns.time, search: true },
  {
    name: "text filter on number",
    column: rateLimits.count,
    filter: { type: VALUE_TYPES.TEXT },
  },
  {
    name: "text filter on native enum",
    column: metadataColumns.nativeEnum,
    filter: { type: VALUE_TYPES.TEXT },
  },
  {
    name: "number filter on text",
    column: users.name,
    filter: { type: VALUE_TYPES.NUMBER },
  },
  {
    name: "number filter on boolean",
    column: users.emailVerified,
    filter: { type: VALUE_TYPES.NUMBER },
  },
  { name: "date filter on text", column: users.name, filter: { type: VALUE_TYPES.DATE_TIME } },
  {
    name: "date filter on naive Date timestamp",
    column: metadataColumns.naive,
    filter: { type: VALUE_TYPES.DATE_TIME },
  },
  {
    name: "date filter on naive string timestamp",
    column: metadataColumns.naiveString,
    filter: { type: VALUE_TYPES.DATE_TIME },
  },
  {
    name: "date filter on date-only column",
    column: metadataColumns.date,
    filter: { type: VALUE_TYPES.DATE_TIME },
  },
  {
    name: "enum filter on number",
    column: rateLimits.count,
    filter: { type: VALUE_TYPES.ENUM, values: ["active"] },
  },
  {
    name: "enum filter on UUID",
    column: users.id,
    filter: { type: VALUE_TYPES.ENUM, values: ["active"] },
  },
  {
    name: "boolean filter on text",
    column: users.name,
    filter: { type: VALUE_TYPES.BOOLEAN },
  },
  {
    name: "enum values outside text enum",
    column: userPreferences.locale,
    filter: { type: VALUE_TYPES.ENUM, values: ["en", "fr"] },
  },
  {
    name: "enum values outside native enum",
    column: metadataColumns.nativeEnum,
    filter: { type: VALUE_TYPES.ENUM, values: ["active", "missing"] },
  },
];
it("retains 19 incompatible physical query mappings", () => {
  expect(invalidDeclarations).toHaveLength(19);
});
it.each(invalidDeclarations)("rejects $name at creation with the logical field", (entry) => {
  expect(() => createMappedDeclaration(entry)).toThrowError(Error);
  expect(() => createMappedDeclaration(entry)).toThrow("candidate");
});

const validDeclarations: DeclarationCase[] = [
  { name: "text search", column: users.name, search: true },
  { name: "text enum search", column: userPreferences.locale, search: true },
  { name: "varchar search", column: metadataColumns.varchar, search: true },
  { name: "char search", column: metadataColumns.char, search: true },
  { name: "text filter on text", column: users.name, filter: { type: VALUE_TYPES.TEXT } },
  {
    name: "text filter on text enum",
    column: userPreferences.locale,
    filter: { type: VALUE_TYPES.TEXT },
  },
  {
    name: "text filter on varchar",
    column: metadataColumns.varchar,
    filter: { type: VALUE_TYPES.TEXT },
  },
  {
    name: "text filter on char",
    column: metadataColumns.char,
    filter: { type: VALUE_TYPES.TEXT },
  },
  {
    name: "number filter on integer",
    column: rateLimits.count,
    filter: { type: VALUE_TYPES.NUMBER },
  },
  {
    name: "number filter on smallint",
    column: metadataColumns.smallint,
    filter: { type: VALUE_TYPES.NUMBER },
  },
  {
    name: "number filter on bigint",
    column: metadataColumns.bigint,
    filter: { type: VALUE_TYPES.NUMBER },
  },
  {
    name: "number filter on numeric string",
    column: metadataColumns.numeric,
    filter: { type: VALUE_TYPES.NUMBER },
  },
  {
    name: "number filter on numeric number",
    column: metadataColumns.numericNumber,
    filter: { type: VALUE_TYPES.NUMBER },
  },
  {
    name: "number filter on real",
    column: metadataColumns.real,
    filter: { type: VALUE_TYPES.NUMBER },
  },
  {
    name: "number filter on double",
    column: metadataColumns.double,
    filter: { type: VALUE_TYPES.NUMBER },
  },
  {
    name: "date filter on zoned Date timestamp",
    column: users.createdAt,
    filter: { type: VALUE_TYPES.DATE_TIME },
  },
  {
    name: "date filter on zoned string timestamp",
    column: metadataColumns.zonedString,
    filter: { type: VALUE_TYPES.DATE_TIME },
  },
  {
    name: "enum filter on text",
    column: users.name,
    filter: { type: VALUE_TYPES.ENUM, values: ["active"] },
  },
  {
    name: "enum subset of text enum",
    column: userPreferences.locale,
    filter: { type: VALUE_TYPES.ENUM, values: ["en"] },
  },
  {
    name: "enum subset of native enum",
    column: metadataColumns.nativeEnum,
    filter: { type: VALUE_TYPES.ENUM, values: ["active"] },
  },
  {
    name: "boolean filter on boolean",
    column: users.emailVerified,
    filter: { type: VALUE_TYPES.BOOLEAN },
  },
];
it("retains 21 supported physical query mappings", () => {
  expect(validDeclarations).toHaveLength(21);
});
it.each(validDeclarations)("accepts $name at creation", (entry) => {
  expect(() => createMappedDeclaration(entry)).not.toThrow();
});

const naiveCursorColumns = [metadataColumns.naive, metadataColumns.naiveString];
it("retains both naive timestamp cursor modes", () => {
  expect(naiveCursorColumns).toHaveLength(2);
});
it.each(naiveCursorColumns)(
  "rejects naive cursor timestamp $columnType with its logical field",
  async (column) => {
    const definition = createSearchConfig({
      item: declarationItemSchema,
      fields: { candidate: { valueType: VALUE_TYPES.TEXT, sort: true } },
      defaultSort: "candidate",
    });
    const list = createListQuery(definition, users, (table) => ({
      id: table.id,
      candidate: column,
    }));
    await expect(
      list.paginateCursor(definition.cursorInput.parse({ pagination: "cursor" }), {
        scope: () => undefined,
        rows: async () => {
          throw new Error("Unexpected SQL");
        },
        exists: async () => {
          throw new Error("Unexpected SQL");
        },
      }),
    ).rejects.toThrow("candidate");
  },
);

// Omission is a compile-time configuration error, including a field used only for keyword search.
function _assertColumnCompleteness() {
  // @ts-expect-error Every declared search/filter/sort field and id must be mapped.
  const incomplete: ListColumns<typeof userDefinition, typeof users> = (table) => ({
    id: table.id,
    name: table.name,
  });
  return incomplete;
}

it("rejects a derived condition whose query family differs from the configured field", () => {
  const definition = createSearchConfig({
    item: z.object({ id: z.uuid(), name: z.string(), status: z.enum(["active", "disabled"]) }),
    fields: {
      name: { valueType: VALUE_TYPES.TEXT, sort: true },
      status: { valueType: VALUE_TYPES.ENUM, filter: true },
    },
    defaultSort: "name",
  });
  expect(() =>
    createListQuery(definition, users, (table) => ({
      id: table.id,
      name: table.name,
      status: { type: VALUE_TYPES.BOOLEAN, expression: sql`${table.disabledAt} is not null` },
    })),
  ).toThrow("Incompatible derived filter: status");
});

it("compiles case-insensitive literal text matching for core and aliased relational queries", async () => {
  const inserted = await runtime.db
    .insert(users)
    .values([
      { name: String.raw`ALpha%_\One`, email: `${crypto.randomUUID()}@example.test` },
      { name: "ALphaXXOne", email: `${crypto.randomUUID()}@example.test` },
    ])
    .returning({ id: users.id });
  const input = userDefinition.input.parse({
    filter: {
      combinator: "and",
      rules: [{ field: "name", operator: "contains", value: String.raw`alpha%_\one` }],
    },
  });
  const query = createListQuery(userDefinition, users, userColumns).compile(input);
  const ids = inserted.map(({ id }) => id);
  const core = await runtime.db
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, ids), query.where(users)))
    .orderBy(...query.orderBy(users));
  const relational = await runtime.db.query.users.findMany({
    columns: { id: true },
    where: { RAW: (table) => and(inArray(table.id, ids), query.where(table)) ?? sql`false` },
    orderBy: query.orderBy,
  });
  expect(core).toStrictEqual([inserted[0]]);
  expect(relational).toStrictEqual(core);
});

// Exercise the public compiler through the relational adapter, scoped to this file's fixtures.
async function findUserIds(rawInput: unknown) {
  const query = createListQuery(userDefinition, users, userColumns).compile(
    userDefinition.input.parse(rawInput),
  );
  const rows = await runtime.db.query.users.findMany({
    columns: { id: true },
    where: { RAW: (table) => and(inArray(table.id, fixtureIds), query.where(table)) ?? sql`false` },
    orderBy: query.orderBy,
  });
  return rows.map(({ id }) => id);
}

const userFilterCases = [
  { field: "name", operator: "contains", value: "alpha", indexes: [0, 2] },
  { field: "name", operator: "doesNotContain", value: "alpha", indexes: [1, 3] },
  { field: "name", operator: "=", value: String.raw`alpha%_\one`, indexes: [0] },
  { field: "name", operator: "!=", value: String.raw`alpha%_\one`, indexes: [1, 2, 3] },
  { field: "name", operator: "beginsWith", value: "ALPHA", indexes: [0, 2] },
  { field: "name", operator: "endsWith", value: "ONE", indexes: [0] },
  { field: "image", operator: "null", indexes: [2] },
  { field: "image", operator: "notNull", indexes: [0, 1, 3] },
  { field: "image", operator: "!=", value: "alpha", indexes: [1, 3] },
  { field: "image", operator: "doesNotContain", value: "alpha", indexes: [1, 3] },
  { field: "createdAt", operator: "<", value: "2026-10-04T10:00:00.000002+10:00", indexes: [0] },
  { field: "createdAt", operator: "<=", value: "2026-10-04T00:00:00.000002Z", indexes: [0, 1, 2] },
  { field: "createdAt", operator: ">", value: "2026-10-04T00:00:00.000002Z", indexes: [3] },
  { field: "createdAt", operator: ">=", value: "2026-10-04T00:00:00.000002Z", indexes: [1, 2, 3] },
  {
    field: "createdAt",
    operator: "between",
    value: ["2026-10-04T00:00:00.000001Z", "2026-10-04T00:00:00.000003Z"],
    indexes: [0, 1, 2],
  },
  { field: "emailVerified", operator: "=", value: true, indexes: [0, 2] },
];
it("retains all 16 user field/operator cases", () => {
  expect(userFilterCases).toHaveLength(16);
});
it.each(userFilterCases)(
  "compiles $field $operator in PostgreSQL",
  async ({ indexes, ...rule }) => {
    expect(
      await findUserIds({ sort: "id", filter: { combinator: "and", rules: [rule] } }),
    ).toStrictEqual(indexes.map((index) => fixtureIds[index]));
  },
);

const numberDefinition = createSearchConfig({
  item: z.object({ id: z.uuid(), count: z.number() }),
  fields: { count: { valueType: VALUE_TYPES.MONEY, filter: true, sort: true } },
  defaultSort: "count",
});
it("preserves date/money presentation aliases through existing physical SQL query families", () => {
  expect(userDefinition.fields.createdAt.valueType).toBe(VALUE_TYPES.DATE);
  expect(userDefinition.filters.createdAt.type).toBe(VALUE_TYPES.DATE_TIME);
  expect(numberDefinition.fields.count.valueType).toBe(VALUE_TYPES.MONEY);
  expect(numberDefinition.filters.count.type).toBe(VALUE_TYPES.NUMBER);
  const dateConfig = createSearchConfig({
    item: declarationItemSchema,
    fields: {
      id: { valueType: VALUE_TYPES.TEXT, sort: true },
      candidate: { valueType: VALUE_TYPES.DATE, filter: true },
    },
    defaultSort: "id",
  });
  expect(() =>
    createListQuery(dateConfig, users, (table) => ({
      id: table.id,
      candidate: metadataColumns.date,
    })),
  ).toThrow("candidate");
});

const numberCases = [
  { operator: "=", value: 2, expected: [2] },
  { operator: "!=", value: 2, expected: [1, 3, 4] },
  { operator: "<", value: 2, expected: [1] },
  { operator: "<=", value: 2, expected: [1, 2] },
  { operator: ">", value: 2, expected: [3, 4] },
  { operator: ">=", value: 2, expected: [2, 3, 4] },
  { operator: "between", value: [2, 3], expected: [2, 3] },
  { operator: "<", value: 1.5, expected: [1] },
];
it("retains all numeric operators and a fractional bound", () => {
  expect(numberCases).toHaveLength(8);
});
it.each(numberCases)("compiles numeric $operator $value", async ({ operator, value, expected }) => {
  const query = createListQuery(numberDefinition, rateLimits, (table) => ({
    id: table.id,
    count: table.count,
  })).compile(
    numberDefinition.input.parse({
      filter: { combinator: "and", rules: [{ field: "count", operator, value }] },
    }),
  );
  const rows = await runtime.db
    .select({ count: rateLimits.count })
    .from(rateLimits)
    .where(and(inArray(rateLimits.id, fixtureIds), query.where(rateLimits)))
    .orderBy(...query.orderBy(rateLimits));
  expect(rows.map(({ count }) => count)).toStrictEqual(expected);
});

const enumDefinition = createSearchConfig({
  item: z.object({ id: z.uuid(), locale: z.enum(["en", "zh-CN"]) }),
  fields: {
    locale: { valueType: VALUE_TYPES.ENUM, filter: true },
    id: { valueType: VALUE_TYPES.TEXT, sort: true },
  },
  defaultSort: "id",
});
const enumCases = [
  { operator: "=", value: "en", indexes: [0, 2, 3] },
  { operator: "!=", value: "en", indexes: [1] },
  { operator: "in", value: ["zh-CN"], indexes: [1] },
  { operator: "notIn", value: ["zh-CN"], indexes: [0, 2, 3] },
];
it("retains all four enum operators", () => {
  expect(enumCases).toHaveLength(4);
});
it.each(enumCases)("compiles enum $operator", async ({ operator, value, indexes }) => {
  const query = createListQuery(enumDefinition, userPreferences, (table) => ({
    id: table.id,
    locale: table.locale,
  })).compile(
    enumDefinition.input.parse({
      filter: { combinator: "and", rules: [{ field: "locale", operator, value }] },
    }),
  );
  const rows = await runtime.db
    .select({ id: userPreferences.id })
    .from(userPreferences)
    .where(and(inArray(userPreferences.id, fixtureIds), query.where(userPreferences)))
    .orderBy(...query.orderBy(userPreferences));
  expect(rows.map(({ id }) => id)).toStrictEqual(indexes.map((index) => fixtureIds[index]));
});

it("combines AND/OR groups and keyword fields without interpreting SQL or LIKE syntax", async () => {
  expect(await findUserIds({ sort: "id", q: "  NEEDLE  " })).toStrictEqual([fixtureIds[1]]);
  expect(await findUserIds({ sort: "id", q: "%_\\" })).toStrictEqual([fixtureIds[0]]);
  expect(await findUserIds({ sort: "id", q: "' OR true --" })).toStrictEqual([]);
  expect(await findUserIds({ sort: "id", q: " " })).toStrictEqual([...fixtureIds]);
  expect(
    await findUserIds({
      sort: "id",
      filter: {
        combinator: "and",
        rules: [
          { field: "emailVerified", operator: "=", value: true },
          {
            combinator: "or",
            rules: [
              { field: "name", operator: "beginsWith", value: "Beta" },
              { field: "image", operator: "null" },
            ],
          },
        ],
      },
    }),
  ).toStrictEqual([fixtureIds[2]]);
});

it("uses the declared default and keeps repeated sort values stable in both directions", async () => {
  expect(await findUserIds({})).toStrictEqual([
    fixtureIds[3],
    fixtureIds[2],
    fixtureIds[1],
    fixtureIds[0],
  ]);
  expect(await findUserIds({ sort: "createdAt" })).toStrictEqual([...fixtureIds]);
  expect(await findUserIds({ sort: "-id" })).toStrictEqual([...fixtureIds].reverse());
});

it("matches no rows for a nonblank keyword when no search fields are declared", async () => {
  const definition = createSearchConfig({
    ...userDefinition,
    fields: {
      ...userDefinition.fields,
      name: { ...userDefinition.fields.name, keyword: false },
      email: { ...userDefinition.fields.email, keyword: false },
    },
  });
  const list = createListQuery(definition, users, userColumns);
  const query = list.compile(definition.input.parse({ q: "Alice" }));
  expect(
    await runtime.db.select({ id: users.id }).from(users).where(query.where(users)),
  ).toStrictEqual([]);
});

it("keeps NULL in negative enum membership", async () => {
  const definition = createSearchConfig({
    item: z.object({ id: z.uuid(), image: z.enum(["Alpha", "Beta", "Gamma"]).nullable() }),
    fields: {
      image: { valueType: VALUE_TYPES.ENUM, filter: true },
      id: { valueType: VALUE_TYPES.TEXT, sort: true },
    },
    defaultSort: "id",
  });
  const query = createListQuery(definition, users, (table) => ({
    id: table.id,
    image: table.image,
  })).compile(
    definition.input.parse({
      filter: {
        combinator: "and",
        rules: [{ field: "image", operator: "notIn", value: ["Alpha"] }],
      },
    }),
  );
  const rows = await runtime.db
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, fixtureIds), query.where(users)))
    .orderBy(...query.orderBy(users));
  expect(rows).toStrictEqual([{ id: fixtureIds[1] }, { id: fixtureIds[2] }, { id: fixtureIds[3] }]);
});

const offsetDefinition = createSearchConfig({
  item: z.object({ id: z.uuid(), name: z.string() }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, keyword: true, filter: true },
    id: { valueType: VALUE_TYPES.TEXT, sort: true },
  },
  defaultSort: "id",
});
const offsetList = createListQuery(offsetDefinition, users, (table) => ({
  id: table.id,
  name: table.name,
}));

it("runs offset count and rows concurrently and re-reads the last page within the same scope", async () => {
  const rowsStarted = Promise.withResolvers<void>();
  const offsets: number[] = [];
  const page = await offsetList.paginateOffset(
    offsetDefinition.offsetInput.parse({ page: 99, pageSize: 2 }),
    {
      scope: (table) => inArray(table.id, fixtureIds.slice(0, 3)),
      count: async (where) => {
        await rowsStarted.promise;
        return runtime.db.$count(users, where(users));
      },
      rows: async ({ where, orderBy, limit, offset }) => {
        offsets.push(offset);
        rowsStarted.resolve();
        return runtime.db.query.users.findMany({
          columns: { id: true, name: true },
          where: { RAW: where },
          orderBy,
          limit,
          offset,
        });
      },
    },
  );
  expect(offsets).toStrictEqual([196, 2]);
  expect(page).toStrictEqual({
    items: [{ id: fixtureIds[2], name: "alpha other" }],
    pagination: {
      page: 2,
      pageSize: 2,
      total: 3,
      pageCount: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    },
  });
});

it("returns corrected empty offset metadata and preserves keyword scope", async () => {
  const page = await offsetList.paginateOffset(
    offsetDefinition.offsetInput.parse({ page: 99, pageSize: 200, q: "no matching fixture" }),
    {
      scope: (table) => inArray(table.id, fixtureIds),
      count: (where) => runtime.db.$count(users, where(users)),
      rows: ({ where, orderBy, limit, offset }) =>
        runtime.db.query.users.findMany({
          columns: { id: true, name: true },
          where: { RAW: where },
          orderBy,
          limit,
          offset,
        }),
    },
  );
  expect(page).toStrictEqual({
    items: [],
    pagination: {
      page: 1,
      pageSize: 100,
      total: 0,
      pageCount: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  });
});

const offsetCases = [
  {
    page: -2,
    pageSize: 0,
    actualPage: 1,
    actualSize: 1,
    indexes: [0],
    pageCount: 4,
    next: true,
    previous: false,
  },
  {
    page: 2,
    pageSize: 2,
    actualPage: 2,
    actualSize: 2,
    indexes: [2, 3],
    pageCount: 2,
    next: false,
    previous: true,
  },
  {
    page: 1,
    pageSize: 20,
    actualPage: 1,
    actualSize: 20,
    indexes: [0, 1, 2, 3],
    pageCount: 1,
    next: false,
    previous: false,
  },
];
it("retains three ordinary and clamped offset pages", () => {
  expect(offsetCases).toHaveLength(3);
});
it.each(offsetCases)(
  "returns exact offset metadata for page $page size $pageSize",
  async ({ page, pageSize, actualPage, actualSize, indexes, pageCount, next, previous }) => {
    const result = await offsetList.paginateOffset(
      offsetDefinition.offsetInput.parse({ page, pageSize }),
      {
        scope: (table) => inArray(table.id, fixtureIds),
        count: (where) => runtime.db.$count(users, where(users)),
        rows: ({ where, orderBy, limit, offset }) =>
          runtime.db.query.users.findMany({
            columns: { id: true, name: true },
            where: { RAW: where },
            orderBy,
            limit,
            offset,
          }),
      },
    );
    expect(result).toStrictEqual({
      items: indexes.map((index) => ({ id: fixtures[index]?.id, name: fixtures[index]?.name })),
      pagination: {
        page: actualPage,
        pageSize: actualSize,
        total: 4,
        pageCount,
        hasNextPage: next,
        hasPreviousPage: previous,
      },
    });
  },
);

const cursorDefinition = userDefinition;
const cursorList = createListQuery(cursorDefinition, users, userColumns);

it("requires a table-aware scope for both pagination modes", () => {
  type Scope = { scope: (table: typeof users) => SQL | undefined };
  expectTypeOf<
    Pick<Parameters<typeof offsetList.paginateOffset>[1], "scope">
  >().toEqualTypeOf<Scope>();
  expectTypeOf<
    Pick<Parameters<typeof cursorList.paginateCursor>[1], "scope">
  >().toEqualTypeOf<Scope>();
  expectTypeOf<Awaited<ReturnType<typeof offsetList.paginateOffset>>["items"]>().toEqualTypeOf<
    { id: string; name: string }[]
  >();
});

it("preserves keyword and field predicates when the explicit scope returns undefined", async () => {
  const tag = crypto.randomUUID();
  const name = `Search-${tag}-Included`;
  const [matching] = await runtime.db
    .insert(users)
    .values([
      { name, email: `${crypto.randomUUID()}@unscoped.test` },
      { name: `Search-${tag}-Excluded`, email: `${crypto.randomUUID()}@unscoped.test` },
      { name: `Other-${tag}-Included`, email: `${crypto.randomUUID()}@unscoped.test` },
    ])
    .returning({ id: users.id, name: users.name });
  if (!matching) {
    throw new Error("Expected the matching fixture");
  }
  const search = {
    q: `Search-${tag}`,
    filter: {
      combinator: "and",
      rules: [{ field: "name", operator: "contains", value: "Included" }],
    },
  };
  const offset = await offsetList.paginateOffset(offsetDefinition.offsetInput.parse(search), {
    scope: () => undefined,
    count: (where) => runtime.db.$count(users, where(users)),
    rows: ({ where, orderBy, limit, offset }) =>
      runtime.db.query.users.findMany({
        columns: { id: true, name: true },
        where: { RAW: where },
        orderBy,
        limit,
        offset,
      }),
  });
  expect(offset.items).toStrictEqual([matching]);
  expect(offset.pagination).toStrictEqual({
    page: 1,
    pageSize: 20,
    total: 1,
    pageCount: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  const cursor = await offsetList.paginateCursor(
    offsetDefinition.cursorInput.parse({
      ...search,
      pagination: "cursor",
    }),
    {
      scope: () => undefined,
      rows: async ({ where, orderBy, limit, cursorValue }) =>
        (
          await runtime.db.query.users.findMany({
            columns: { id: true, name: true },
            extras: { cursorValue },
            where: { RAW: where },
            orderBy,
            limit,
          })
        ).map(({ cursorValue, ...item }) => ({ item, cursorValue })),
      exists: async (where) => (await runtime.db.$count(users, where(users))) > 0,
    },
  );
  expect(cursor.items).toStrictEqual([matching]);
  expect(cursor.pagination).toStrictEqual({
    pageSize: 20,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: expect.any(String),
    endCursor: expect.any(String),
  });
});

const unsupportedCursorDates = [
  "0000-01-01T00:00:00Z",
  "2026-10-04T00:00:00+16:00",
  "2026-10-04T00:00:00-16:00",
  "2026-10-04T00:00:00+23:59",
];
it("retains four unsupported cursor date values", () => {
  expect(unsupportedCursorDates).toHaveLength(4);
});
it.each(unsupportedCursorDates)(
  "rejects unsupported cursor date %s before executing callbacks",
  async (value) => {
    const cursor = btoa(JSON.stringify({ s: "createdAt", k: [value, fixtureIds[0]] }))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "");
    const callbacks = {
      scope: () => undefined,
      rows: async () => {
        throw new Error("Rows must not execute for an invalid cursor");
      },
      exists: async () => {
        throw new Error("Existence must not execute for an invalid cursor");
      },
    };
    await expect(
      cursorList.paginateCursor(
        cursorDefinition.cursorInput.parse({
          pagination: "cursor",
          sort: "createdAt",
          after: cursor,
        }),
        callbacks,
      ),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      data: { issues: [{ path: ["after"], code: "INVALID_VALUE" }] },
    });
    await expect(
      cursorList.paginateCursor(
        cursorDefinition.cursorInput.parse({
          pagination: "cursor",
          sort: "createdAt",
          before: cursor,
        }),
        callbacks,
      ),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      data: { issues: [{ path: ["before"], code: "INVALID_VALUE" }] },
    });
  },
);

const supportedDateBounds = [
  { value: "0001-01-01T00:00:00Z", indexes: [] },
  { value: "9999-12-31T23:59:59.999999Z", indexes: [0, 1, 2, 3] },
  { value: "2026-10-04T15:59:00.000002+15:59", indexes: [0] },
  { value: "2026-10-03T08:01:00.000002-15:59", indexes: [0] },
];
it("retains four accepted date profile boundaries", () => {
  expect(supportedDateBounds).toHaveLength(4);
});
it.each(supportedDateBounds)(
  "binds accepted date boundary $value without rounding",
  async ({ value, indexes }) => {
    expect(
      await findUserIds({
        sort: "id",
        filter: { combinator: "and", rules: [{ field: "createdAt", operator: "<", value }] },
      }),
    ).toStrictEqual(indexes.map((index) => fixtureIds[index]));
    const codec = createCursorCodec("createdAt", users.createdAt);
    expect(codec.decode(codec.encode(value, fixtureIds[0]), "after")).toStrictEqual({
      value,
      id: fixtureIds[0],
    });
  },
);

const longTextCases = [
  { name: "ASCII", prefix: "x".repeat(400) },
  { name: "Unicode", prefix: "李🦊".repeat(150) },
];
it("retains both long text cursor encodings", () => {
  expect(longTextCases).toHaveLength(2);
});
it.each(longTextCases)(
  "round-trips long $name database positions through the next request schema",
  async ({ prefix }) => {
    const inserted = await runtime.db
      .insert(users)
      .values([
        { name: `${prefix}A`, email: `${crypto.randomUUID()}@long-cursor.test` },
        { name: `${prefix}B`, email: `${crypto.randomUUID()}@long-cursor.test` },
      ])
      .returning({ id: users.id });
    const scope = inserted.map(({ id }) => id);
    const first = await readCursorPage({ sort: "name", pageSize: 1 }, scope);
    expect(first.pagination.endCursor?.length).toBeGreaterThan(512);
    expect(
      createCursorCodec("name", users.name).decode(first.pagination.endCursor ?? "", "after").value,
    ).toBe(`${prefix}A`);
    const second = await readCursorPage(
      { sort: "name", pageSize: 1, after: first.pagination.endCursor },
      scope,
    );
    expect(second.items.map(({ name }) => name)).toStrictEqual([`${prefix}B`]);
    expect(second.pagination.hasNextPage).toBe(false);
    expect(second.pagination.hasPreviousPage).toBe(true);
    const previous = await readCursorPage(
      { sort: "name", pageSize: 1, before: second.pagination.startCursor },
      scope,
    );
    expect(previous.items.map(({ name }) => name)).toStrictEqual([`${prefix}A`]);
  },
);

// This adapter is service-shaped: all SQL execution and row projection remain outside infrastructure.
async function readCursorPage(rawInput: unknown, scope: readonly string[] = fixtureIds) {
  return cursorList.paginateCursor(
    cursorDefinition.cursorInput.parse({
      ...z.record(z.string(), z.unknown()).parse(rawInput),
      pagination: "cursor",
    }),
    {
      scope: (table) => inArray(table.id, scope),
      rows: async ({ where, orderBy, limit, cursorValue }) => {
        const rows = await runtime.db.query.users.findMany({
          columns: {
            id: true,
            name: true,
            email: true,
            image: true,
            emailVerified: true,
            createdAt: true,
          },
          extras: { cursorValue },
          where: { RAW: where },
          orderBy,
          limit,
        });
        return rows.map(({ cursorValue: value, ...item }) => ({
          item: { ...item, createdAt: item.createdAt.toISOString() },
          cursorValue: value,
        }));
      },
      exists: async (where) => (await runtime.db.$count(users, where(users))) > 0,
    },
  );
}

const cursorOrders = [
  { sort: "createdAt", indexes: [0, 1, 2, 3] },
  { sort: "-createdAt", indexes: [3, 2, 1, 0] },
  { sort: "id", indexes: [0, 1, 2, 3] },
  { sort: "-id", indexes: [3, 2, 1, 0] },
  { sort: "emailVerified", indexes: [1, 3, 0, 2] },
];
it("retains five bidirectional cursor sorting cases", () => {
  expect(cursorOrders).toHaveLength(5);
});
it.each(cursorOrders)(
  "traverses duplicate sort values forward and backward with $sort",
  async ({ sort, indexes }) => {
    let page = await readCursorPage({ sort, pageSize: 1 });
    const forward: string[] = [];
    for (let index = 0; index < 4; index++) {
      expect(page.items.map(({ id }) => id)).toStrictEqual([fixtureIds[indexes[index] ?? -1]]);
      expect(page.pagination.hasPreviousPage).toBe(index > 0);
      expect(page.pagination.hasNextPage).toBe(index < 3);
      forward.push(...page.items.map(({ id }) => id));
      if (index < 3) {
        page = await readCursorPage({ sort, pageSize: 1, after: page.pagination.endCursor });
      }
    }
    expect(new Set(forward).size).toBe(4);
    for (let index = 3; index >= 0; index--) {
      expect(page.items.map(({ id }) => id)).toStrictEqual([fixtureIds[indexes[index] ?? -1]]);
      expect(page.pagination.hasPreviousPage).toBe(index > 0);
      expect(page.pagination.hasNextPage).toBe(index < 3);
      if (index > 0) {
        page = await readCursorPage({ sort, pageSize: 1, before: page.pagination.startCursor });
      }
    }
    expect(page.items[0]?.id).toBe(forward[0]);
  },
);

it("allows offset-only sort mappings and rejects selected nullable cursor sorts before SQL", async () => {
  const definition = createSearchConfig({
    ...cursorDefinition,
    fields: {
      name: { valueType: VALUE_TYPES.TEXT, sort: true },
      image: { valueType: VALUE_TYPES.TEXT, sort: true },
    },
    defaultSort: "name",
  });
  const list = createListQuery(definition, users, userColumns);
  expect(list.compile(definition.offsetInput.parse({ sort: "image" }))).toBeDefined();
  await expect(
    list.paginateCursor(definition.cursorInput.parse({ pagination: "cursor" }), {
      scope: () => undefined,
      rows: async () => [],
      exists: async () => false,
    }),
  ).resolves.toStrictEqual({
    items: [],
    pagination: {
      pageSize: 20,
      hasNextPage: false,
      hasPreviousPage: false,
      startCursor: null,
      endCursor: null,
    },
  });
  let callbackCount = 0;
  await expect(
    list.paginateCursor(
      definition.cursorInput.parse({ pagination: "cursor", sort: "image", after: "invalid" }),
      {
        scope: () => undefined,
        rows: async () => {
          callbackCount++;
          return [];
        },
        exists: async () => {
          callbackCount++;
          return false;
        },
      },
    ),
  ).rejects.toThrow("non-null");
  expect(callbackCount).toBe(0);
});

it("requires a non-null UUID cursor tie-breaker even when id is not the selected sort", async () => {
  const definition = createSearchConfig({
    ...cursorDefinition,
    fields: { createdAt: { valueType: VALUE_TYPES.DATE_TIME, sort: true } },
    defaultSort: "createdAt",
  });
  for (const column of [users.image, users.email]) {
    const list = createListQuery(definition, users, (table) => ({
      ...userColumns(table),
      id: column,
    }));
    await expect(
      list.paginateCursor(definition.cursorInput.parse({ pagination: "cursor" }), {
        scope: () => undefined,
        rows: async () => [],
        exists: async () => false,
      }),
    ).rejects.toThrow("non-null UUID");
  }
});

it("keeps cursor selection metadata private and reports empty pages at both endpoints", async () => {
  const page = await readCursorPage({ sort: "createdAt", pageSize: 100 });
  expect(page.items).toHaveLength(4);
  expect(page.items[0]).not.toHaveProperty("cursorValue");
  expect(page.items[0]?.createdAt).toBe("2026-10-04T00:00:00.000Z");
  expect(page.items).toStrictEqual(
    fixtures.map(({ id, name, image, emailVerified }) => ({
      id,
      name,
      image,
      emailVerified,
      createdAt: "2026-10-04T00:00:00.000Z",
      email: expect.any(String),
    })),
  );
  const after = await readCursorPage({ sort: "createdAt", after: page.pagination.endCursor });
  const before = await readCursorPage({ sort: "createdAt", before: page.pagination.startCursor });
  expect(after).toStrictEqual({
    items: [],
    pagination: {
      pageSize: 20,
      hasNextPage: false,
      hasPreviousPage: true,
      startCursor: null,
      endCursor: null,
    },
  });
  expect(before).toStrictEqual({
    items: [],
    pagination: {
      pageSize: 20,
      hasNextPage: true,
      hasPreviousPage: false,
      startCursor: null,
      endCursor: null,
    },
  });
  expect(await readCursorPage({ q: "no fixture matches" })).toStrictEqual({
    items: [],
    pagination: {
      pageSize: 20,
      hasNextPage: false,
      hasPreviousPage: false,
      startCursor: null,
      endCursor: null,
    },
  });
});

it("preserves database-default timestamp positions even when display dates have millisecond precision", async () => {
  const inserted = await runtime.db
    .insert(users)
    .values([
      { name: "Default one", email: `${crypto.randomUUID()}@cursor.test` },
      { name: "Default two", email: `${crypto.randomUUID()}@cursor.test` },
    ])
    .returning({ id: users.id });
  const scope = inserted.map(({ id }) => id).sort();
  const first = await readCursorPage({ sort: "createdAt", pageSize: 1 }, scope);
  const position = createCursorCodec("createdAt", users.createdAt).decode(
    first.pagination.endCursor ?? "",
    "after",
  );
  expect(
    await runtime.db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, position.id), sql`${users.createdAt} = ${position.value}`)),
  ).toStrictEqual([{ id: scope[0] }]);
  const second = await readCursorPage(
    { sort: "createdAt", pageSize: 1, after: first.pagination.endCursor },
    scope,
  );
  expect(second.items.map(({ id }) => id)).toStrictEqual([scope[1]]);
  expect(second.pagination.hasPreviousPage).toBe(true);
  expect(second.pagination.hasNextPage).toBe(false);
});

it("uses string cursor positions after the anchor is deleted", async () => {
  const inserted = await runtime.db
    .insert(users)
    .values([
      { name: "A anchor", email: `${crypto.randomUUID()}@cursor.test` },
      { name: "B remaining", email: `${crypto.randomUUID()}@cursor.test` },
    ])
    .returning({ id: users.id });
  const scope = inserted.map(({ id }) => id);
  const first = await readCursorPage({ sort: "name", pageSize: 1 }, scope);
  const anchorId = first.items[0]?.id;
  if (!anchorId) {
    throw new Error("Expected anchor");
  }
  await runtime.db.delete(users).where(eq(users.id, anchorId));
  const second = await readCursorPage(
    { sort: "name", pageSize: 1, after: first.pagination.endCursor },
    scope,
  );
  expect(second.items.map(({ name }) => name)).toStrictEqual(["B remaining"]);
  expect(second.pagination.hasNextPage).toBe(false);
  expect(second.pagination.hasPreviousPage).toBe(false);
});

it("computes cursor flags within the keyword scope and accepts a missing boundary position", async () => {
  const first = await readCursorPage({ sort: "createdAt", pageSize: 1 });
  const second = await readCursorPage({
    sort: "createdAt",
    q: "Beta",
    after: first.pagination.endCursor,
  });
  expect(second.items.map(({ id }) => id)).toStrictEqual([fixtureIds[1]]);
  expect(second.pagination.hasPreviousPage).toBe(false);
  expect(second.pagination.hasNextPage).toBe(false);
  const beyond = createCursorCodec("createdAt", users.createdAt).encode(
    "2027-01-01T00:00:00Z",
    crypto.randomUUID(),
  );
  expect(await readCursorPage({ sort: "createdAt", after: beyond })).toStrictEqual({
    items: [],
    pagination: {
      pageSize: 20,
      hasNextPage: false,
      hasPreviousPage: true,
      startCursor: null,
      endCursor: null,
    },
  });
  await expect(
    readCursorPage({ sort: "name", after: first.pagination.endCursor }),
  ).rejects.toBeInstanceOf(TenonValidationException);
});

it("keeps rows and both opposite-side flags within scope for external anchors", async () => {
  const all = await readCursorPage({ sort: "id", pageSize: 100 });
  const scope = fixtureIds.slice(1, 3);
  const pages = [
    await readCursorPage({ sort: "id", after: all.pagination.startCursor }, scope),
    await readCursorPage({ sort: "id", before: all.pagination.endCursor }, scope),
  ];
  expect(pages).toHaveLength(2);
  for (const page of pages) {
    expect(page.items.map(({ id }) => id)).toStrictEqual(scope);
    expect(page.pagination.hasPreviousPage).toBe(false);
    expect(page.pagination.hasNextPage).toBe(false);
  }
});

it("pages through integer sort positions with service-owned projections", async () => {
  const definition = numberDefinition;
  const list = createListQuery(definition, rateLimits, (table) => ({
    id: table.id,
    count: table.count,
  }));
  const after = createCursorCodec("count", rateLimits.count).encode(2, fixtureIds[1]);
  const page = await list.paginateCursor(
    definition.cursorInput.parse({ pagination: "cursor", pageSize: 1, after }),
    {
      scope: (table) => inArray(table.id, fixtureIds),
      rows: async ({ where, orderBy, limit, cursorValue }) => {
        const rows = await runtime.db
          .select({
            id: rateLimits.id,
            count: rateLimits.count,
            cursorValue: cursorValue(rateLimits),
          })
          .from(rateLimits)
          .where(where(rateLimits))
          .orderBy(...orderBy(rateLimits))
          .limit(limit);
        return rows.map(({ cursorValue: value, ...item }) => ({ item, cursorValue: value }));
      },
      exists: async (where) => (await runtime.db.$count(rateLimits, where(rateLimits))) > 0,
    },
  );
  expect(page).toStrictEqual({
    items: [{ id: fixtureIds[2], count: 3 }],
    pagination: {
      pageSize: 1,
      hasNextPage: true,
      hasPreviousPage: true,
      startCursor: expect.any(String),
      endCursor: expect.any(String),
    },
  });
});

it("requires physical JSONB for localized keywords and text for ordinary keywords", () => {
  const localized = createSearchConfig({
    item: z.object({ id: z.uuid(), name: localizedTextSchema }),
    fields: {
      id: { valueType: "text", sort: true },
      name: { valueType: "text", keyword: "localizedText" },
    },
    defaultSort: "id",
  });
  expect(() =>
    createListQuery(localized, roles, (table) => ({ id: table.id, name: table.name })),
  ).not.toThrow();
  const incompatible = [roles.key, metadataColumns.json, users.id];
  expect(incompatible).toHaveLength(3);
  for (const name of incompatible) {
    expect(() => createListQuery(localized, roles, (table) => ({ id: table.id, name }))).toThrow(
      "Localized-text search field must map to a JSONB column: name",
    );
  }
  const ordinary = createSearchConfig({
    item: z.object({ id: z.uuid(), name: z.string() }),
    fields: { id: { valueType: "text", sort: true }, name: { valueType: "text", keyword: true } },
    defaultSort: "id",
  });
  expect(() =>
    createListQuery(ordinary, roles, (table) => ({ id: table.id, name: table.name })),
  ).toThrow("Search field must map to a text column: name");
});

it("keeps localized value predicates alias-aware for count, relational rows and retries", async () => {
  const tag = crypto.randomUUID();
  const fixtureNames = [
    { en: "Glyph-" + tag, "zh-CN": "文字-" + tag },
    { en: String.raw`Needle%_\Z-` + tag, "zh-CN": "Needle-" + tag },
  ];
  const fixtures = await runtime.db
    .insert(roles)
    .values(fixtureNames.map((name) => ({ key: crypto.randomUUID(), name })))
    .returning({ id: roles.id });
  const ids = fixtures.map((row) => row.id);
  const config = createSearchConfig({
    item: z.object({ id: z.uuid(), key: z.string(), name: localizedTextSchema }),
    fields: {
      key: { valueType: "text", keyword: true, sort: true },
      name: { valueType: "text", keyword: "localizedText" },
    },
    defaultSort: "key",
  });
  const list = createListQuery(config, roles, (table) => ({
    id: table.id,
    key: table.key,
    name: table.name,
  }));
  const callbacks = {
    scope: (table: typeof roles) => inArray(table.id, ids),
    count: (where: (table: typeof roles) => ReturnType<typeof sql>) =>
      runtime.db.$count(roles, where(roles)),
    rows: async ({
      where,
      orderBy,
      limit,
      offset,
    }: Parameters<Parameters<typeof list.paginateOffset>[1]["rows"]>[0]) =>
      runtime.db.query.roles.findMany({
        columns: { id: true, key: true, name: true },
        where: { RAW: where },
        orderBy,
        limit,
        offset,
      }),
  };
  const matching = await list.paginateOffset(
    config.offsetInput.parse({ q: "needle", page: 99, pageSize: 1 }),
    callbacks,
  );
  expect(matching.pagination).toMatchObject({ total: 1, page: 1, pageCount: 1 });
  expect(matching.items[0]?.name).toStrictEqual(fixtureNames[1]);
  const literal = await list.paginateOffset(
    config.offsetInput.parse({ q: "%_\\", pageSize: 100 }),
    callbacks,
  );
  expect(literal.items[0]?.name).toStrictEqual(fixtureNames[1]);
  for (const q of ["en", "zh-CN", '"', ":", "' or true --"]) {
    const result = await list.paginateOffset(config.offsetInput.parse({ q }), callbacks);
    expect(result.items).toStrictEqual([]);
    expect(result.pagination.total).toBe(0);
  }
});

// Related mappings serve keyword matching only; ordering and filter keys reject them at compile time.
function _assertRelatedKeywordOnly() {
  type UserColumns = ListColumns<typeof userDefinition, typeof users>;
  const related = { related: roles, on: sql`true`, column: roles.key };
  const keyword: UserColumns = (table) => ({ ...userColumns(table), email: related });
  // @ts-expect-error A sorted keyword field stays physical.
  const sorted: UserColumns = (table) => ({ ...userColumns(table), name: related });
  // @ts-expect-error A filter field cannot match through a related table.
  const filtered: UserColumns = (table) => ({ ...userColumns(table), image: related });
  return [keyword, sorted, filtered];
}

// Audit rows own their actors and target, so every assertion stays within this file's records.
const auditTag = crypto.randomUUID();
const auditActorIds = [crypto.randomUUID(), crypto.randomUUID()] as const;
const auditTargetId = crypto.randomUUID();
const auditIds: string[] = [];
const auditDefinition = createSearchConfig({
  item: z.object({
    id: z.uuid(),
    occurredAt: z.iso.datetime({ offset: true }),
    actorId: z.uuid().nullable(),
    targetId: z.uuid().nullable(),
    actorName: z.string(),
    actorEmail: z.string(),
  }),
  fields: {
    occurredAt: { valueType: VALUE_TYPES.DATE_TIME, sort: true },
    actorId: { valueType: VALUE_TYPES.REFERENCE, filter: true },
    targetId: { valueType: VALUE_TYPES.REFERENCE, filter: true },
    actorName: { valueType: VALUE_TYPES.TEXT, keyword: true },
    actorEmail: { valueType: VALUE_TYPES.TEXT, keyword: true },
  },
  defaultSort: "-occurredAt",
});
const auditList = createListQuery(auditDefinition, auditLogs, (table) => ({
  id: table.id,
  occurredAt: table.occurredAt,
  actorId: table.actorId,
  targetId: table.targetId,
  actorName: { related: users, on: eq(users.id, table.actorId), column: users.name },
  actorEmail: { related: users, on: eq(users.id, table.actorId), column: users.email },
}));
beforeAll(async () => {
  await runtime.db.insert(users).values([
    {
      id: auditActorIds[0],
      name: String.raw`Audit%_\Actor ` + auditTag,
      email: `literal-${auditTag}@audit.test`,
    },
    {
      id: auditActorIds[1],
      name: `AuditXXActor ${auditTag}`,
      email: `other-${auditTag}@audit.test`,
    },
  ]);
  // Newest first: the other actor's record, then the literal actor's targeted and untargeted records.
  const rows = await runtime.db
    .insert(auditLogs)
    .values(
      [
        { actorId: auditActorIds[1], targetId: null, occurredAt: "2026-10-04T00:00:00.000003Z" },
        {
          actorId: auditActorIds[0],
          targetId: auditTargetId,
          occurredAt: "2026-10-04T00:00:00.000002Z",
        },
        { actorId: auditActorIds[0], targetId: null, occurredAt: "2026-10-04T00:00:00.000001Z" },
      ].map(({ occurredAt, ...row }) => ({
        ...row,
        action: "user.update",
        targetType: "user",
        outcome: "success" as const,
        requestId: auditTag,
        occurredAt: sql`${occurredAt}::timestamptz`,
      })),
    )
    .returning({ id: auditLogs.id });
  auditIds.push(...rows.map(({ id }) => id));
});

// Run one compiled predicate through a core query and an aliased relational query with a relation.
async function findAuditIds(rawInput: unknown) {
  const query = auditList.compile(auditDefinition.input.parse(rawInput));
  const core = await runtime.db
    .select({ id: auditLogs.id })
    .from(auditLogs)
    .where(and(inArray(auditLogs.id, auditIds), query.where(auditLogs)))
    .orderBy(...query.orderBy(auditLogs));
  const relational = runtime.db.query.auditLogs.findMany({
    columns: { id: true },
    with: { actor: { columns: { name: true } } },
    where: { RAW: (table) => and(inArray(table.id, auditIds), query.where(table)) ?? sql`false` },
    orderBy: query.orderBy,
  });
  // The relational root is aliased; a correlation naming the original table would not resolve.
  expect(relational.toSQL().sql).not.toContain('"audit_logs".');
  expect((await relational).map(({ id }) => ({ id }))).toStrictEqual(core);
  return core.map(({ id }) => auditIds.indexOf(id));
}

it("matches related keyword columns literally on core and aliased relational queries", async () => {
  expect(await findAuditIds({ q: String.raw`audit%_\actor` })).toStrictEqual([1, 2]);
  expect(await findAuditIds({ q: `OTHER-${auditTag}` })).toStrictEqual([0]);
  expect(await findAuditIds({ q: auditTag })).toStrictEqual([0, 1, 2]);
  expect(await findAuditIds({ q: "' or true --" })).toStrictEqual([]);
});

it("requires related keyword columns to be text and keeps localized keywords physical", () => {
  const definition = createSearchConfig({
    item: z.object({ id: z.uuid(), actorName: z.string() }),
    fields: {
      id: { valueType: VALUE_TYPES.TEXT, sort: true },
      actorName: { valueType: VALUE_TYPES.TEXT, keyword: true },
    },
    defaultSort: "id",
  });
  const incompatible = [users.createdAt, users.id, users.emailVerified];
  expect(incompatible).toHaveLength(3);
  for (const column of incompatible) {
    expect(() =>
      createListQuery(definition, auditLogs, (table) => ({
        id: table.id,
        actorName: { related: users, on: eq(users.id, table.actorId), column },
      })),
    ).toThrow("Search field must map to a text column: actorName");
  }
  const localized = createSearchConfig({
    item: z.object({ id: z.uuid(), name: localizedTextSchema }),
    fields: {
      id: { valueType: VALUE_TYPES.TEXT, sort: true },
      name: { valueType: VALUE_TYPES.TEXT, keyword: "localizedText" },
    },
    defaultSort: "id",
  });
  expect(() =>
    createListQuery(localized, userRoles, (table) => ({
      id: table.userId,
      name: { related: roles, on: eq(roles.id, table.roleId), column: roles.name },
    })),
  ).toThrow("Localized-text search field must map to a JSONB column: name");
});

it("shares the related keyword predicate across offset count, rows and cursor existence", async () => {
  const offset = await auditList.paginateOffset(
    auditDefinition.offsetInput.parse({ q: String.raw`audit%_\actor`, page: 99, pageSize: 1 }),
    {
      scope: (table) => inArray(table.id, auditIds),
      count: (where) => runtime.db.$count(auditLogs, where(auditLogs)),
      rows: async ({ where, orderBy, limit, offset }) => {
        const rows = await runtime.db.query.auditLogs.findMany({
          columns: auditItemColumns,
          with: { actor: { columns: { name: true, email: true } } },
          where: { RAW: where },
          orderBy,
          limit,
          offset,
        });
        return rows.map(toAuditItem);
      },
    },
  );
  expect(offset).toMatchObject({
    items: [{ id: auditIds[2] }],
    pagination: { page: 2, total: 2, pageCount: 2 },
  });
  const first = await readAuditCursorPage({ pageSize: 1 });
  expect(first.items.map(({ id }) => id)).toStrictEqual([auditIds[0]]);
  // The other actor's anchor is outside the keyword scope, so existence must not count it.
  const matching = await readAuditCursorPage({
    q: String.raw`audit%_\actor`,
    after: first.pagination.endCursor,
  });
  expect(matching.items.map(({ id }) => id)).toStrictEqual([auditIds[1], auditIds[2]]);
  expect(matching.pagination.hasPreviousPage).toBe(false);
  expect(matching.pagination.hasNextPage).toBe(false);
  const previous = await readAuditCursorPage({
    q: String.raw`audit%_\actor`,
    before: matching.pagination.startCursor,
  });
  expect(previous.items).toStrictEqual([]);
  expect(previous.pagination.hasNextPage).toBe(true);
});

const auditItemColumns = { id: true, occurredAt: true, actorId: true, targetId: true } as const;
// Project relational rows and their loaded actor into the declared item, as a service would.
function toAuditItem({
  actor,
  occurredAt,
  ...row
}: {
  id: string;
  occurredAt: Date;
  actorId: string | null;
  targetId: string | null;
  actor: { name: string; email: string } | null;
}) {
  if (!actor) {
    throw new Error("Expected an audit actor");
  }
  return {
    ...row,
    occurredAt: occurredAt.toISOString(),
    actorName: actor.name,
    actorEmail: actor.email,
  };
}

// Rows use the relational alias and existence uses the core table, as an audit service would.
async function readAuditCursorPage(rawInput: Record<string, unknown>) {
  return auditList.paginateCursor(
    auditDefinition.cursorInput.parse({ ...rawInput, pagination: "cursor" }),
    {
      scope: (table) => inArray(table.id, auditIds),
      rows: async ({ where, orderBy, limit, cursorValue }) => {
        const rows = await runtime.db.query.auditLogs.findMany({
          columns: auditItemColumns,
          with: { actor: { columns: { name: true, email: true } } },
          extras: { cursorValue },
          where: { RAW: where },
          orderBy,
          limit,
        });
        return rows.map(({ cursorValue: value, ...row }) => ({
          item: toAuditItem(row),
          cursorValue: value,
        }));
      },
      exists: async (where) =>
        (
          await runtime.db
            .select({ id: auditLogs.id })
            .from(auditLogs)
            .where(where(auditLogs))
            .limit(1)
        ).length > 0,
    },
  );
}

const acceptedReferenceColumns = [auditLogs.actorId, auditLogs.targetId, users.id];
const rejectedReferenceColumns = [
  users.name,
  metadataColumns.varchar,
  metadataColumns.nativeEnum,
  rateLimits.count,
  users.createdAt,
];
it("retains three UUID and five non-UUID reference mappings", () => {
  expect(acceptedReferenceColumns).toHaveLength(3);
  expect(rejectedReferenceColumns).toHaveLength(5);
});
it.each(acceptedReferenceColumns)("accepts a reference filter on UUID column $name", (column) => {
  expect(() =>
    createMappedDeclaration({ name: "reference", column, filter: { type: VALUE_TYPES.REFERENCE } }),
  ).not.toThrow();
});
it.each(rejectedReferenceColumns)(
  "rejects a reference filter on $columnType column $name at creation",
  (column) => {
    expect(() =>
      createMappedDeclaration({
        name: "reference",
        column,
        filter: { type: VALUE_TYPES.REFERENCE },
      }),
    ).toThrow("Incompatible reference filter column: candidate");
  },
);

it("rejects a derived expression standing in for a reference filter", () => {
  const definition = createSearchConfig({
    item: z.object({ id: z.uuid(), actorId: z.uuid() }),
    fields: {
      id: { valueType: VALUE_TYPES.TEXT, sort: true },
      actorId: { valueType: VALUE_TYPES.REFERENCE, filter: true },
    },
    defaultSort: "id",
  });
  expect(() =>
    createListQuery(definition, auditLogs, (table) => ({
      id: table.id,
      actorId: { type: VALUE_TYPES.TEXT, expression: sql`${table.actorId}::text` },
    })),
  ).toThrow("Incompatible derived filter: actorId");
});

const referenceCases = [
  { field: "actorId", operator: "in", value: [auditActorIds[0]], indexes: [1, 2] },
  {
    field: "actorId",
    operator: "in",
    value: [auditActorIds[0].toUpperCase(), auditActorIds[1]],
    indexes: [0, 1, 2],
  },
  { field: "actorId", operator: "notIn", value: [auditActorIds[0]], indexes: [0] },
  { field: "targetId", operator: "in", value: [auditTargetId], indexes: [1] },
  { field: "targetId", operator: "notIn", value: [auditTargetId], indexes: [0, 2] },
  { field: "targetId", operator: "null", indexes: [0, 2] },
  { field: "targetId", operator: "notNull", indexes: [1] },
];
it("retains seven reference operator cases", () => {
  expect(referenceCases).toHaveLength(7);
});
it.each(referenceCases)(
  "compiles reference $field $operator on core and aliased relational queries",
  async ({ indexes, ...rule }) => {
    expect(await findAuditIds({ filter: { combinator: "and", rules: [rule] } })).toStrictEqual(
      indexes,
    );
  },
);

const nullableDateDefinition = createSearchConfig({
  item: z.object({ id: z.uuid(), lastSignInAt: z.iso.datetime({ offset: true }).nullable() }),
  fields: { lastSignInAt: { valueType: VALUE_TYPES.DATE_TIME, filter: true, sort: true } },
  defaultSort: "lastSignInAt",
});
const nullableDateList = createListQuery(nullableDateDefinition, users, (table) => ({
  id: table.id,
  lastSignInAt: { column: table.disabledAt, sortNulls: "lowest" },
}));

// Own isolated rows make scope omissions and NULL/microsecond boundary mistakes observable.
async function readNullableDatePage(rawInput: unknown, scope: string[]) {
  const raw = z.record(z.string(), z.unknown()).parse(rawInput);
  return nullableDateList.paginateCursor(
    nullableDateDefinition.cursorInput.parse({ ...raw, pagination: "cursor" }),
    {
      scope: (table) => inArray(table.id, scope),
      rows: async ({ where, orderBy, limit, cursorValue }) => {
        const rows = await runtime.db.query.users.findMany({
          columns: { id: true, disabledAt: true },
          extras: { cursorValue },
          where: { RAW: where },
          orderBy,
          limit,
        });
        return rows.map(({ id, disabledAt, cursorValue }) => ({
          item: { id, lastSignInAt: disabledAt?.toISOString() ?? null },
          cursorValue,
        }));
      },
      exists: async (where) => (await runtime.db.$count(users, where(users))) > 0,
    },
  );
}

it("orders lowest-null timestamps with exact alias-safe bidirectional private cursor positions", async () => {
  const instants = [
    null,
    null,
    "2026-10-14T00:00:00.123455Z",
    "2026-10-14T00:00:00.123456Z",
    "2026-10-14T00:00:00.123456Z",
  ];
  const scope = Array.from({ length: instants.length }, () => crypto.randomUUID()).sort();
  await runtime.db.insert(users).values(
    instants.map((instant, index) => ({
      id: scope[index],
      name: "Nullable cursor",
      email: `${crypto.randomUUID()}@nullable.test`,
      disabledAt: instant === null ? null : sql`${instant}::timestamptz`,
    })),
  );
  // An out-of-scope record must never affect either page-direction flag.
  await runtime.db.insert(users).values({
    name: "Outside",
    email: `${crypto.randomUUID()}@nullable.test`,
    disabledAt: sql`'9999-01-01T00:00:00Z'::timestamptz`,
  });
  for (const sort of ["lastSignInAt", "-lastSignInAt"] as const) {
    const expected = sort.startsWith("-") ? scope.toReversed() : scope;
    const input = nullableDateDefinition.offsetInput.parse({ sort, pageSize: 100 });
    const offset = await nullableDateList.paginateOffset(input, {
      scope: (table) => inArray(table.id, scope),
      count: (where) => runtime.db.$count(users, where(users)),
      rows: async ({ where, orderBy, limit, offset }) =>
        (
          await runtime.db.query.users.findMany({
            columns: { id: true, disabledAt: true },
            where: { RAW: where },
            orderBy,
            limit,
            offset,
          })
        ).map(({ id, disabledAt }) => ({ id, lastSignInAt: disabledAt?.toISOString() ?? null })),
    });
    expect(offset.items.map(({ id }) => id)).toStrictEqual(expected);
    expect(offset.pagination.total).toBe(5);
    let page = await readNullableDatePage({ sort, pageSize: 1 }, scope);
    for (let index = 0; index < expected.length; index++) {
      expect(page.items.map(({ id }) => id)).toStrictEqual([expected[index]]);
      expect(page.items[0]).not.toHaveProperty("cursorValue");
      expect(page.pagination.hasPreviousPage).toBe(index > 0);
      expect(page.pagination.hasNextPage).toBe(index < expected.length - 1);
      if (index < expected.length - 1) {
        page = await readNullableDatePage(
          { sort, pageSize: 1, after: page.pagination.endCursor },
          scope,
        );
      }
    }
    for (let index = expected.length - 1; index >= 0; index--) {
      expect(page.items.map(({ id }) => id)).toStrictEqual([expected[index]]);
      expect(page.pagination.hasPreviousPage).toBe(index > 0);
      expect(page.pagination.hasNextPage).toBe(index < expected.length - 1);
      if (index > 0) {
        page = await readNullableDatePage(
          { sort, pageSize: 1, before: page.pagination.startCursor },
          scope,
        );
      }
    }
    const before = await readNullableDatePage({ sort, before: page.pagination.startCursor }, scope);
    expect(before.items).toStrictEqual([]);
    expect(before.pagination).toMatchObject({ hasPreviousPage: false, hasNextPage: true });
  }
  for (const [operator, expected] of [
    ["null", scope.slice(0, 2)],
    ["notNull", scope.slice(2)],
  ] as const) {
    const page = await readNullableDatePage(
      { filter: { combinator: "and", rules: [{ field: "lastSignInAt", operator }] } },
      scope,
    );
    expect(page.items.map(({ id }) => id)).toStrictEqual(expected);
  }
  const range = await readNullableDatePage(
    {
      filter: {
        combinator: "and",
        rules: [
          {
            field: "lastSignInAt",
            operator: "between",
            value: ["2026-10-14T00:00:00.123456Z", "2026-10-14T00:00:00.123457Z"],
          },
        ],
      },
    },
    scope,
  );
  expect(range.items.map(({ id }) => id)).toStrictEqual(scope.slice(3));
  const finite = await readNullableDatePage(
    {
      filter: { combinator: "and", rules: [{ field: "lastSignInAt", operator: "notNull" }] },
      pageSize: 1,
    },
    scope,
  );
  expect(
    createCursorCodec("lastSignInAt", { column: users.disabledAt, sortNulls: "lowest" }).decode(
      finite.pagination.endCursor ?? "",
      "after",
    ).value,
  ).toBe(instants[2]);
});

it("rejects a lowest-null mapping on other scalar and naive timestamp columns", () => {
  const columns = [users.image, metadataColumns.naive];
  expect(columns).toHaveLength(2);
  for (const column of columns) {
    expect(() =>
      createListQuery(nullableDateDefinition, users, (table) => ({
        id: table.id,
        lastSignInAt: { column, sortNulls: "lowest" },
      })),
    ).toThrow("timezone");
  }
});

it("retains nullable notIn rows inside an OR subgroup on core and relational aliases", async () => {
  expect(
    await findAuditIds({
      filter: {
        combinator: "and",
        rules: [
          {
            combinator: "or",
            rules: [
              { field: "targetId", operator: "notIn", value: [auditTargetId] },
              { field: "actorId", operator: "in", value: [auditActorIds[0]] },
            ],
          },
        ],
      },
    }),
  ).toStrictEqual([0, 1, 2]);
});
