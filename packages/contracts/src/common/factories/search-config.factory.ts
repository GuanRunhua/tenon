import { z } from "zod";

import {
  DEFAULT_PAGE_SIZE,
  KEYWORD_MAX_LENGTH,
  MAX_PAGE_SIZE,
  VALUE_TYPES,
} from "#/common/constants/list-query.constants.ts";
import { createFilterTreeSchema } from "#/common/schemas/filter-tree.schema.ts";
import type { FilterField, FilterFields } from "#/common/schemas/filter-tree.schema.ts";
import { createCursorPageSchema, createOffsetPageSchema } from "#/common/schemas/page.schema.ts";
import type {
  ListFieldKey,
  ListItemSchema,
  ListPageSize,
  ListQueryParameter,
  SearchCapabilityKey,
  SearchFields,
  SearchFilterFields,
  SearchSortKey,
  SearchField,
  TypedSearchConfig,
} from "#/common/types/list-query.types.ts";

const RESERVED_KEYS = new Set([
  "pagination",
  "page",
  "pageSize",
  "sort",
  "q",
  "filter",
  "after",
  "before",
]);

// Ordinary wrappers keep the inner field's query identity; the root still validates accepted values.
function unwrapFieldSchema(root: z.ZodType): z.ZodType | undefined {
  let schema = root;
  while (
    schema instanceof z.ZodNullable ||
    schema instanceof z.ZodOptional ||
    schema instanceof z.ZodReadonly ||
    schema instanceof z.ZodDefault ||
    schema instanceof z.ZodPrefault
  ) {
    const inner = schema.unwrap();
    if (!(inner instanceof z.ZodType)) {
      return undefined;
    }
    schema = inner;
  }
  return schema;
}

// Only finite, identity-preserving string enums can supply query choices through public Zod APIs.
function getEnumValues(root: z.ZodType): readonly [string, ...string[]] {
  const schema = unwrapFieldSchema(root);
  if (!(schema instanceof z.ZodEnum)) {
    throw new Error("Unsupported enum schema");
  }
  const values: string[] = [];
  for (const candidate of schema.options) {
    if (typeof candidate !== "string") {
      throw new Error("Unsupported enum value");
    }
    try {
      const parsed = root.safeParse(candidate);
      if (parsed.success) {
        if (parsed.data !== candidate) {
          throw new Error("Unsupported enum transformation");
        }
        values.push(candidate);
      }
    } catch (error) {
      if (error instanceof z.core.$ZodAsyncError) {
        throw new Error("Unsupported async enum refinement", { cause: error });
      }
      throw error;
    }
  }
  const [first, ...rest] = values;
  if (first === undefined) {
    throw new Error("Unsupported enum with no accepted choices");
  }
  return [first, ...rest];
}

// Localized keywords accept flat string objects with mandatory English, never filter/sort claims.
function isLocalizedTextSchema(schema: z.ZodType): boolean {
  if (!(schema instanceof z.ZodObject) || schema.shape.en?.safeParse(undefined).success !== false) {
    return false;
  }
  const values = Object.values(schema.shape);
  const { catchall } = schema.def;
  if (catchall !== undefined && !(catchall instanceof z.ZodNever)) {
    values.push(catchall);
  }
  return (
    Object.hasOwn(schema.shape, "en") &&
    values.every((value) => {
      if (!(value instanceof z.ZodType)) {
        return false;
      }
      let field = value;
      while (field instanceof z.ZodOptional || field instanceof z.ZodReadonly) {
        const inner = field.unwrap();
        if (!(inner instanceof z.ZodType)) {
          return false;
        }
        field = inner;
      }
      return (
        field instanceof z.ZodString ||
        (field instanceof z.ZodEnum && field.options.every((value) => typeof value === "string"))
      );
    })
  );
}

// Presentation aliases retain the existing numeric and zoned-timestamp query families.
function getFilterType(valueType: SearchField["valueType"]): FilterField["type"] {
  if (valueType === VALUE_TYPES.DATE) {
    return VALUE_TYPES.DATE_TIME;
  }
  if (valueType === VALUE_TYPES.MONEY) {
    return VALUE_TYPES.NUMBER;
  }
  return valueType;
}

// Validate generated keys and normalized kinds against the authoritative capability declaration.
function hasFilterFields<Fields extends Readonly<Record<string, SearchField | undefined>>>(
  filters: FilterFields,
  fields: Fields,
): filters is SearchFilterFields<Fields> {
  return (
    Object.keys(fields).every((key) => {
      const field = fields[key];
      const filter = filters[key];
      return field?.filter
        ? filter !== undefined && filter.type === getFilterType(field.valueType)
        : filter === undefined;
    }) && Object.keys(filters).every((key) => Object.hasOwn(fields, key))
  );
}

// Keep the generic Zod enum declaration small enough for emitted consumer checking.
function createSortSchema<Field extends string>(
  fields: readonly Field[],
): z.ZodType<Field | `-${Field}`, Field | `-${Field}`> {
  const descending = fields.map((field): `-${Field}` => `-${field}`);
  return z.enum([...fields, ...descending]);
}

// One field declaration supplies editor metadata, strict expressions and both caller-selected modes.
export function createSearchConfig<
  Item extends ListItemSchema,
  const Fields extends SearchFields<NoInfer<Item>>,
>(config: {
  item: Item;
  fields: Fields &
    Record<
      | Exclude<keyof Fields, ListFieldKey<NoInfer<Item>>>
      | Extract<keyof Fields, ListQueryParameter>,
      never
    >;
  defaultSort: SearchSortKey<NoInfer<Fields>> | `-${SearchSortKey<NoInfer<Fields>>}`;
  defaultPageSize?: ListPageSize;
}): TypedSearchConfig<Item, Fields> {
  const filters: FilterFields = {};
  const keys = new Set(Object.keys(config.fields));
  const entries = Object.entries(config.fields).filter(
    (
      entry,
    ): entry is [
      Extract<keyof Fields, string>,
      NonNullable<Fields[Extract<keyof Fields, string>]>,
    ] => Object.hasOwn(config.fields, entry[0]),
  );
  const keywordFields: SearchCapabilityKey<Fields, "keyword">[] = entries
    .filter(
      (
        entry,
      ): entry is [
        SearchCapabilityKey<Fields, "keyword">,
        NonNullable<Fields[SearchCapabilityKey<Fields, "keyword">]>,
      ] => entry[1].keyword === true || entry[1].keyword === "localizedText",
    )
    .map(([key]) => key);
  const sort: SearchSortKey<Fields>[] = entries
    .filter(
      (entry): entry is [SearchSortKey<Fields>, NonNullable<Fields[SearchSortKey<Fields>]>] =>
        entry[1].sort === true,
    )
    .map(([key]) => key);
  for (const [key, field] of entries) {
    const schema = config.item.shape[key];
    if (!(schema instanceof z.ZodType) || RESERVED_KEYS.has(key)) {
      throw new Error(`Search field key collision: ${key}`);
    }
    if (
      field.keyword === "localizedText" &&
      (field.valueType !== VALUE_TYPES.TEXT ||
        field.filter ||
        field.sort ||
        !isLocalizedTextSchema(schema))
    ) {
      throw new Error(`Invalid localized-text keyword field: ${key}`);
    }
    // References filter a UUID foreign key by membership; they are never matched or ordered as text.
    if (
      field.valueType === VALUE_TYPES.REFERENCE &&
      (field.keyword || field.sort || !(unwrapFieldSchema(schema) instanceof z.ZodUUID))
    ) {
      throw new Error(`Invalid reference field: ${key}`);
    }
    if (field.valueType === VALUE_TYPES.DATE_TIME || field.valueType === VALUE_TYPES.DATE) {
      for (const suffix of ["from", "to"]) {
        if (
          keys.has(`${key}.${suffix}`) ||
          Object.hasOwn(config.item.shape, `${key}.${suffix}`) ||
          RESERVED_KEYS.has(`${key}.${suffix}`)
        ) {
          throw new Error(`Search date key collision: ${key}.${suffix}`);
        }
      }
    }
    if (!field.filter) {
      continue;
    }
    const nullable = schema.safeParse(null);
    const nullability =
      nullable.success && nullable.data === null ? { nullable: true as const } : {};
    const type = getFilterType(field.valueType);
    const filter: FilterField =
      type === VALUE_TYPES.ENUM
        ? { type, values: getEnumValues(schema), ...nullability }
        : { type, ...nullability };
    filters[key] = filter;
  }
  if (!hasFilterFields<Fields>(filters, config.fields)) {
    throw new Error("Invalid search field metadata");
  }
  const sortSchema = createSortSchema(sort);
  if (!sortSchema.safeParse(config.defaultSort).success) {
    throw new Error("Default sort must be enabled");
  }
  const commonShape = {
    pageSize: z
      .int()
      .transform((size) => Math.min(MAX_PAGE_SIZE, Math.max(1, size)))
      .default(config.defaultPageSize ?? DEFAULT_PAGE_SIZE),
    sort: sortSchema.optional().transform((value) => value ?? config.defaultSort),
    q: z
      .string()
      .trim()
      .max(KEYWORD_MAX_LENGTH)
      .transform((value) => value || undefined)
      .optional(),
    filter: createFilterTreeSchema(filters).optional(),
  };
  const offsetInput = z.object({
    ...commonShape,
    pagination: z.literal("offset").default("offset"),
    page: z
      .int()
      .transform((page) => Math.max(1, page))
      .default(1),
    after: z.never().optional(),
    before: z.never().optional(),
  });
  const cursorShape = z.object({
    ...commonShape,
    pagination: z.literal("cursor"),
    page: z.never().optional(),
    after: z.string().optional(),
    before: z.string().optional(),
  });
  const cursorInput = z.preprocess((value: z.input<typeof cursorShape>, context) => {
    if (
      typeof value === "object" &&
      value !== null &&
      value.after !== undefined &&
      value.before !== undefined
    ) {
      const keys = Object.keys(value);
      context.addIssue({
        code: "custom",
        path: [keys.indexOf("after") > keys.indexOf("before") ? "after" : "before"],
        message: "Use either after or before",
      });
    }
    return value;
  }, cursorShape);
  const inputSchema = z.union([offsetInput, cursorInput]);
  // Select a mode before parsing, retaining nested issue paths instead of union diagnostics.
  const input = z.transform((value: z.input<typeof inputSchema>, context) => {
    const result =
      typeof value === "object" && value !== null && value.pagination === "cursor"
        ? cursorInput.safeParse(value)
        : offsetInput.safeParse(value);
    if (!result.success) {
      result.error.issues.forEach((issue) => context.addIssue({ ...issue }));
      return z.NEVER;
    }
    return result.data;
  });
  const offsetOutput = createOffsetPageSchema(config.item);
  const cursorOutput = createCursorPageSchema(config.item);
  return {
    ...config,
    keywordFields,
    filters,
    sort,
    input,
    output: z.union([offsetOutput, cursorOutput]),
    offsetInput,
    cursorInput,
    offsetOutput,
    cursorOutput,
  };
}
