import { z } from "zod";

import type {
  EnumOptions,
  FilterValue,
} from "#/routes/_app/-components/tenon-table/types/tenon-table.types.ts";

// Select values are scalar; their DOM indices remain separate from real false/zero/empty values.
function isFilterValue(value: unknown): value is FilterValue {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

// Public finite schema choices win; other schemas require explicit module options, never guessed coercions.
export function getQuickFilterValues(
  schema: z.core.$ZodType,
  options?: readonly { value: FilterValue }[],
  enumOptions?: EnumOptions<string>,
): FilterValue[] {
  let candidates: readonly unknown[];
  if (schema instanceof z.ZodEnum) {
    candidates = schema.options;
  } else if (schema instanceof z.ZodBoolean) {
    candidates = [true, false];
  } else if (schema instanceof z.ZodLiteral) {
    candidates = [...schema.values];
  } else if (options) {
    candidates = options.map((option) => option.value);
  } else if (enumOptions) {
    candidates = Object.keys(enumOptions);
  } else {
    throw new Error("A non-enumerable quick filter requires explicit options");
  }
  return [
    ...new Set(
      candidates.map((value) => {
        const result = z.safeParse(schema, value);
        if (!result.success || !isFilterValue(result.data)) {
          throw new Error("Invalid quick-filter option");
        }
        return result.data;
      }),
    ),
  ];
}
