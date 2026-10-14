import { z } from "zod";

import { NULL_REFERENCE_VALUE } from "#/routes/_app/-constants/reference-filter.constants.ts";
import type {
  OrdinaryFilterValue,
  OrdinaryFilterValues,
} from "#/routes/_app/-types/list-search.types.ts";
import { FILTER_TEXT_MAX_LENGTH, VALUE_TYPES } from "@tenon/contracts";
import type { FilterField, FilterTree, SearchConfig } from "@tenon/contracts";

import { createCalendarFilterTreeSchema } from "./filter-tree.util.ts";

// Enum and reference fields hold value sets; a single flat URL value is a one-member set meaning `in`.
export function isMembershipField(field: FilterField) {
  return field.type === VALUE_TYPES.ENUM || field.type === VALUE_TYPES.REFERENCE;
}

// Ordinary values are validated independently of row defaults and query-builder identities.
export function getOrdinaryValueSchema(field: FilterField): z.ZodType<OrdinaryFilterValue> {
  switch (field.type) {
    case VALUE_TYPES.TEXT:
      return z.string().min(1).max(FILTER_TEXT_MAX_LENGTH);
    case VALUE_TYPES.NUMBER:
      return z.number();
    case VALUE_TYPES.BOOLEAN:
      return z.boolean();
    case VALUE_TYPES.ENUM:
      return z
        .array(z.enum(field.values))
        .min(1)
        .refine((values) => new Set(values).size === values.length);
    case VALUE_TYPES.REFERENCE:
      // Mirrors the contract: at most one hundred UUIDs, distinct regardless of letter case.
      return z
        .array(field.nullable ? z.union([z.uuid(), z.literal(NULL_REFERENCE_VALUE)]) : z.uuid())
        .min(1)
        .max(100)
        .refine(
          (values) => new Set(values.map((value) => value.toLowerCase())).size === values.length,
        );
    case VALUE_TYPES.DATE_TIME:
      return z
        .object({ from: z.iso.date().optional(), to: z.iso.date().optional() })
        .refine((value) => value.from !== undefined || value.to !== undefined);
  }
}

// Every retained key and value must satisfy its generated capability and scalar schema.
function hasOrdinaryValues<Config extends SearchConfig>(
  values: Record<string, unknown>,
  config: Config,
): values is OrdinaryFilterValues<Config> {
  return Object.entries(values).every(([key, value]) => {
    const field = config.filters[key];
    return field !== undefined && getOrdinaryValueSchema(field).safeParse(value).success;
  });
}

// Generate a typed partial field map without applying item-schema coercions or defaults.
export function createOrdinaryFilterSchema<Config extends SearchConfig>(config: Config) {
  const shape = Object.fromEntries(
    Object.entries(config.filters).map(([key, field]) => [
      key,
      getOrdinaryValueSchema(field).optional(),
    ]),
  );
  const schema = z.object(shape);
  return z.preprocess(
    (raw, context) => {
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        parsed.error.issues.forEach((issue) => context.addIssue({ ...issue }));
        return z.NEVER;
      }
      return Object.fromEntries(
        Object.entries(parsed.data).filter(([, value]) => value !== undefined),
      );
    },
    z.custom<OrdinaryFilterValues<Config>>(
      (raw) =>
        typeof raw === "object" &&
        raw !== null &&
        hasOrdinaryValues(Object.fromEntries(Object.entries(raw)), config),
    ),
  );
}

// Flat URLs and forms use the same values; applied builder expressions have no reverse projection.
export function getOrdinaryFilterValues<Config extends SearchConfig>(
  search: unknown,
  config: Config,
): OrdinaryFilterValues<Config> {
  const input = typeof search === "object" && search !== null ? search : {};
  if (Object.hasOwn(input, "filter") && Reflect.get(input, "filter") !== undefined) {
    return createOrdinaryFilterSchema(config).parse({});
  }
  const values: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(config.filters)) {
    if (field.type === VALUE_TYPES.DATE_TIME) {
      const from = Reflect.get(input, `${key}.from`);
      const to = Reflect.get(input, `${key}.to`);
      if (from !== undefined || to !== undefined) {
        values[key] = {
          ...(from === undefined ? {} : { from }),
          ...(to === undefined ? {} : { to }),
        };
      }
    } else {
      const value = Reflect.get(input, key);
      if (value !== undefined) {
        values[key] = isMembershipField(field) && !Array.isArray(value) ? [value] : value;
      }
    }
  }
  return createOrdinaryFilterSchema(config).parse(values);
}

// Valid ordinary conditions form one AND tree; an empty valid form clears its condition source.
export function toOrdinaryFilterTree<Config extends SearchConfig>(
  values: unknown,
  config: Config,
):
  | { success: true; data: FilterTree<Config["filters"]> | undefined }
  | { success: false; error: z.ZodError } {
  const parsed = createOrdinaryFilterSchema(config).safeParse(values);
  if (!parsed.success) {
    return { success: false, error: parsed.error };
  }
  const rules: unknown[] = [];
  for (const [key, value] of Object.entries(parsed.data)) {
    const field = config.filters[key];
    if (!field || value === undefined) {
      continue;
    }
    if (
      field.type === VALUE_TYPES.DATE_TIME &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      value !== null
    ) {
      const from = Reflect.get(value, "from");
      const to = Reflect.get(value, "to");
      if (from !== undefined && to !== undefined) {
        rules.push({ field: key, operator: "between", value: [from, to] });
      } else if (from !== undefined) {
        rules.push({ field: key, operator: ">=", value: from });
      } else if (to !== undefined) {
        rules.push({ field: key, operator: "<=", value: to });
      }
    } else if (
      field.type === VALUE_TYPES.REFERENCE &&
      field.nullable &&
      Array.isArray(value) &&
      value.includes(NULL_REFERENCE_VALUE)
    ) {
      const ids = value.filter((id) => id !== NULL_REFERENCE_VALUE);
      const nullRule = { field: key, operator: "null" };
      rules.push(
        ids.length
          ? { combinator: "or", rules: [nullRule, { field: key, operator: "in", value: ids }] }
          : nullRule,
      );
    } else {
      let operator: "in" | "contains" | "=" = "=";
      if (isMembershipField(field)) {
        operator = "in";
      } else if (field.type === VALUE_TYPES.TEXT) {
        operator = "contains";
      }
      rules.push({
        field: key,
        operator,
        value,
      });
    }
  }
  return createCalendarFilterTreeSchema<Config["filters"]>(config.filters)
    .optional()
    .safeParse(rules.length ? { combinator: "and", rules } : undefined);
}

// Emit only generated flat keys, with a scalar encoding for exactly one selected set member.
export function toFlatFilterValues<Config extends SearchConfig>(values: unknown, config: Config) {
  const parsed = createOrdinaryFilterSchema(config).parse(values);
  const flat: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (value === undefined) {
      continue;
    }
    if (
      config.filters[key]?.type === VALUE_TYPES.DATE_TIME &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      value !== null
    ) {
      for (const bound of ["from", "to"]) {
        const date = Reflect.get(value, bound);
        if (date !== undefined) {
          flat[`${key}.${bound}`] = date;
        }
      }
    } else if (Array.isArray(value)) {
      flat[key] = value.length === 1 ? value[0] : value;
    } else {
      flat[key] = value;
    }
  }
  return flat;
}

// Editing checks the selected metadata family; date strings may remain incomplete until submission.
export function changeOrdinaryFilterValue<Config extends SearchConfig>(
  values: OrdinaryFilterValues<Config>,
  name: string,
  value: OrdinaryFilterValue | undefined,
  config: Config,
): OrdinaryFilterValues<Config> {
  const field = config.filters[name];
  if (!field) {
    throw new Error("Undeclared ordinary filter field");
  }
  if (value !== undefined && field.type !== VALUE_TYPES.DATE_TIME) {
    getOrdinaryValueSchema(field).parse(value);
  }
  const next = { ...values };
  if (value === undefined) {
    Reflect.deleteProperty(next, name);
  } else {
    Reflect.set(next, name, value);
  }
  return next;
}

// Runtime metadata iteration reads the typed map without treating arbitrary objects as field values.
export function readOrdinaryFilterValue(
  values: object,
  name: string,
): OrdinaryFilterValue | undefined {
  const value: unknown = Reflect.get(values, name);
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    value === undefined
  ) {
    return value;
  }
  if (Array.isArray(value) && value.every((item: unknown) => typeof item === "string")) {
    return value;
  }
  if (typeof value === "object" && value !== null) {
    const from: unknown = Reflect.get(value, "from");
    const to: unknown = Reflect.get(value, "to");
    if (
      (from === undefined || typeof from === "string") &&
      (to === undefined || typeof to === "string")
    ) {
      return { ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) };
    }
  }
  throw new Error("Invalid ordinary field draft");
}
