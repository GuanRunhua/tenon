import { z } from "zod";

import {
  VALUE_TYPES,
  FILTER_OPERATORS,
  FILTER_TEXT_MAX_LENGTH,
  MAX_FILTER_RULES,
  NULL_OPERATORS,
} from "#/common/constants/list-query.constants.ts";

import { createListDateSchema, dateTimeSchema } from "./list-date.schema.ts";
import { uuidSetSchema } from "./uuid-set.schema.ts";

// Declarations are trusted module configuration; request trees are validated by the schemas below.
export type FilterField =
  | {
      type: Exclude<
        (typeof VALUE_TYPES)[keyof typeof VALUE_TYPES],
        typeof VALUE_TYPES.ENUM | typeof VALUE_TYPES.DATE | typeof VALUE_TYPES.MONEY
      >;
      nullable?: true;
    }
  | {
      type: typeof VALUE_TYPES.ENUM;
      values: readonly [string, ...string[]];
      nullable?: true;
    };
export type FilterFields = Record<string, FilterField>;

export type FilterTreeRule<Field extends string = string> =
  | {
      field: Field;
      operator: (typeof FILTER_OPERATORS)[typeof VALUE_TYPES.TEXT][number];
      value: string;
    }
  | {
      field: Field;
      operator: Exclude<(typeof FILTER_OPERATORS)[typeof VALUE_TYPES.NUMBER][number], "between">;
      value: number;
    }
  | { field: Field; operator: "between"; value: [number, number] }
  | {
      field: Field;
      operator: Exclude<(typeof FILTER_OPERATORS)[typeof VALUE_TYPES.DATE_TIME][number], "between">;
      value: string;
    }
  | { field: Field; operator: "between"; value: [string, string] }
  | { field: Field; operator: "in" | "notIn"; value: string[] }
  | { field: Field; operator: "="; value: boolean }
  | { field: Field; operator: (typeof NULL_OPERATORS)[number] };

export type FilterTreeSubgroup<Field extends string = string> = {
  combinator: "and" | "or";
  rules: FilterTreeRule<Field>[];
};

export type FilterTreeNode<Field extends string = string> =
  | FilterTreeRule<Field>
  | FilterTreeSubgroup<Field>;

export type FilterTreeForKey<Field extends string = string> = {
  combinator: "and" | "or";
  rules: FilterTreeNode<Field>[];
};

export type FilterTreeNodeSchema<Field extends string = string> = z.ZodTransform<
  FilterTreeNode<Field>,
  FilterTreeNode<Field>
>;

export type FilterTreeSchema<Fields extends FilterFields = FilterFields> = z.ZodObject<
  {
    combinator: z.ZodEnum<{ and: "and"; or: "or" }>;
    rules: z.ZodArray<FilterTreeNodeSchema<Extract<keyof Fields, string>>>;
  },
  z.core.$strict
>;

// Validated calendar bounds are inclusive; instant bounds are half-open and must strictly increase.
// Date.parse handles offsets but drops sub-millisecond digits; break ties at the original precision.
function isDateRangeOrdered(from: string, to: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return from <= to;
  }
  const fromTime = Date.parse(from);
  const toTime = Date.parse(to);
  if (fromTime !== toTime) {
    return fromTime < toTime;
  }
  const fromFraction = /\.(\d+)/.exec(from)?.[1] ?? "";
  const toFraction = /\.(\d+)/.exec(to)?.[1] ?? "";
  return fromFraction.padEnd(toFraction.length, "0") < toFraction.padEnd(fromFraction.length, "0");
}

// Operator discriminators preserve native value errors at the submitted rule's path.
function createValueRuleSchema<Field extends string>(
  field: Field,
  definition: FilterField,
  dateValue: z.ZodType<string, string>,
) {
  const fieldSchema = z.literal(field);
  switch (definition.type) {
    case VALUE_TYPES.TEXT: {
      return z.strictObject({
        field: fieldSchema,
        operator: z.enum(FILTER_OPERATORS[VALUE_TYPES.TEXT]),
        value: z.string().min(1).max(FILTER_TEXT_MAX_LENGTH),
      });
    }
    case VALUE_TYPES.NUMBER: {
      return z.discriminatedUnion("operator", [
        z.strictObject({
          field: fieldSchema,
          operator: z.enum(
            FILTER_OPERATORS[VALUE_TYPES.NUMBER].filter((operator) => operator !== "between"),
          ),
          value: z.number(),
        }),
        z
          .strictObject({
            field: fieldSchema,
            operator: z.literal("between"),
            value: z.tuple([z.number(), z.number()]),
          })
          .refine(({ value: [from, to] }) => from <= to),
      ]);
    }
    case VALUE_TYPES.DATE_TIME: {
      return z.discriminatedUnion("operator", [
        z.strictObject({
          field: fieldSchema,
          operator: z.enum(
            FILTER_OPERATORS[VALUE_TYPES.DATE_TIME].filter((operator) => operator !== "between"),
          ),
          value: dateValue,
        }),
        z
          .strictObject({
            field: fieldSchema,
            operator: z.literal("between"),
            value: z.tuple([dateValue, dateValue]),
          })
          .refine(({ value: [from, to] }) => isDateRangeOrdered(from, to), {
            when: ({ value }) =>
              z.object({ value: z.tuple([dateValue, dateValue]) }).safeParse(value).success,
          }),
      ]);
    }
    case VALUE_TYPES.ENUM: {
      const valueSchema = z.enum(definition.values);
      return z.discriminatedUnion("operator", [
        z.strictObject({
          field: fieldSchema,
          operator: z.enum(
            FILTER_OPERATORS[VALUE_TYPES.ENUM].filter(
              (operator) => operator === "=" || operator === "!=",
            ),
          ),
          value: valueSchema,
        }),
        z.strictObject({
          field: fieldSchema,
          operator: z.enum(
            FILTER_OPERATORS[VALUE_TYPES.ENUM].filter(
              (operator) => operator === "in" || operator === "notIn",
            ),
          ),
          value: z
            .array(valueSchema)
            .min(1)
            .refine((values) => new Set(values).size === values.length),
        }),
      ]);
    }
    case VALUE_TYPES.BOOLEAN: {
      return z.strictObject({
        field: fieldSchema,
        operator: z.enum(FILTER_OPERATORS[VALUE_TYPES.BOOLEAN]),
        value: z.boolean(),
      });
    }
    case VALUE_TYPES.REFERENCE: {
      // Enum choices bound their own lists; UUIDs take the shared UUID set bound.
      return z.strictObject({
        field: fieldSchema,
        operator: z.enum(FILTER_OPERATORS[VALUE_TYPES.REFERENCE]),
        value: uuidSetSchema.min(1),
      });
    }
  }
}

// Null checks intentionally omit value; strict objects also reject UI-only metadata.
function createFieldRuleSchema<Field extends string>(
  field: Field,
  definition: FilterField,
  dateValue: z.ZodType<string, string>,
) {
  const valueRuleSchema = createValueRuleSchema(field, definition, dateValue);
  if (!definition.nullable) {
    return z.discriminatedUnion("operator", [valueRuleSchema]);
  }
  return z.discriminatedUnion("operator", [
    valueRuleSchema,
    z.strictObject({ field: z.literal(field), operator: z.enum(NULL_OPERATORS) }),
  ]);
}

// Derive accepted rule fields from the list's declaration so hidden row values cannot be queried.
export function createFilterTreeSchema<const Fields extends FilterFields>(
  filters: Fields,
  { dateValue }: { dateValue?: z.ZodType<string, string> } = {},
): FilterTreeSchema<Fields> {
  const dateSchema = dateValue ? createListDateSchema(dateValue) : dateTimeSchema;
  const entries = Object.entries(filters).filter(
    (entry): entry is [Extract<keyof Fields, string>, Fields[Extract<keyof Fields, string>]] =>
      Object.hasOwn(filters, entry[0]),
  );
  const [first, ...rest] = entries.map(([field, definition]) =>
    createFieldRuleSchema(field, definition, dateSchema),
  );
  const ruleSchema = first ? z.discriminatedUnion("field", [first, ...rest]) : z.never();
  const subgroupSchema = z.strictObject({
    combinator: z.enum(["and", "or"]),
    rules: z.array(ruleSchema).min(1),
  });
  // Select the node shape before parsing so nested failures retain their exact public paths.
  const nodeSchema: FilterTreeNodeSchema<Extract<keyof Fields, string>> = z.transform(
    (input: FilterTreeNode<Extract<keyof Fields, string>>, ctx) => {
      const result =
        typeof input === "object" && input !== null && ("rules" in input || "combinator" in input)
          ? subgroupSchema.safeParse(input)
          : ruleSchema.safeParse(input);
      if (!result.success) {
        result.error.issues.forEach((issue) => ctx.addIssue({ ...issue }));
        return z.NEVER;
      }
      return result.data;
    },
  );
  return z
    .strictObject({ combinator: z.enum(["and", "or"]), rules: z.array(nodeSchema).min(1) })
    .superRefine((tree, ctx) => {
      const count = tree.rules.reduce(
        (total, node) => total + ("rules" in node ? node.rules.length : 1),
        0,
      );
      if (count > MAX_FILTER_RULES) {
        ctx.addIssue({ code: "custom", message: "Too many filter rules" });
      }
    });
}
