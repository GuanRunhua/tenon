import type { FilterTree } from "@tenon/contracts";

// Whether a rule at any depth positively selects the value with `=` or `in`; negations never do.
// Lists use it to widen a base scope, such as soft-deleted rows, before the full expression applies.
export function selectsFilterValue(
  tree: FilterTree | undefined,
  field: string,
  value: string,
): boolean {
  return (
    tree?.rules.some((rule) =>
      "rules" in rule
        ? selectsFilterValue(rule, field, value)
        : rule.field === field &&
          ((rule.operator === "=" && rule.value === value) ||
            (rule.operator === "in" && rule.value.includes(value))),
    ) ?? false
  );
}
