import {
  columnPinningFeature,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
} from "@tanstack/react-table";

import type { FilterOperator } from "#/routes/_app/-utils/query-builder-fields.util.ts";

export const TENON_TABLE_FEATURES = tableFeatures({
  columnPinningFeature,
  rowPaginationFeature,
  rowSortingFeature,
});
export const FILTER_OPERATOR_KEYS = {
  contains: "common:filterOperators.contains",
  doesNotContain: "common:filterOperators.doesNotContain",
  "=": "common:filterOperators.equal",
  "!=": "common:filterOperators.notEqual",
  beginsWith: "common:filterOperators.beginsWith",
  endsWith: "common:filterOperators.endsWith",
  "<": "common:filterOperators.less",
  "<=": "common:filterOperators.lessOrEqual",
  ">": "common:filterOperators.greater",
  ">=": "common:filterOperators.greaterOrEqual",
  between: "common:filterOperators.between",
  in: "common:filterOperators.in",
  notIn: "common:filterOperators.notIn",
  null: "common:filterOperators.null",
  notNull: "common:filterOperators.notNull",
} as const satisfies Record<FilterOperator, string>;
