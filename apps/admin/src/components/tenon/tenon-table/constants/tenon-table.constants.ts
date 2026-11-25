import {
  columnPinningFeature,
  columnVisibilityFeature,
  columnOrderingFeature,
  columnSizingFeature,
  columnResizingFeature,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
} from "@tanstack/react-table";

import { VALUE_TYPES } from "@tenon/contracts";

import type { FilterOperator } from "../utils/query-builder-fields.util.ts";

export const TABLE_TOOLBAR_ICON_CLASSES = "size-8 shrink-0 p-0";
export const TABLE_ICON_FEEDBACK_CLASSES =
  "transition-colors duration-(--tn-duration-hover) motion-reduce:transition-none group-hover/button:group-not-disabled/button:group-not-aria-disabled/button:text-primary group-focus-visible/button:group-not-disabled/button:group-not-aria-disabled/button:text-primary";
// Header ghost buttons: the ghost hover fill is the hovered header's own muted paint, so their
// square takes the input tone, and an open popup leaves the button unfilled.
export const HEADER_ICON_BUTTON_CLASSES =
  "cursor-pointer hover:bg-input/50 aria-expanded:bg-transparent aria-expanded:hover:bg-input/50 dark:hover:bg-input/50 dark:aria-expanded:hover:bg-input/50";
export const TENON_TABLE_FEATURES = tableFeatures({
  columnPinningFeature,
  columnVisibilityFeature,
  columnOrderingFeature,
  columnSizingFeature,
  columnResizingFeature,
  rowPaginationFeature,
  rowSortingFeature,
});
export const TABLE_COLUMN_WIDTHS = {
  text: 200,
  date: 144,
  dateTime: 192,
  number: 120,
  money: 160,
  enum: 144,
  [VALUE_TYPES.BOOLEAN]: 200,
} as const;
export const ROW_OPEN_COLUMN_ID = "tenon-table-row-open";
export const TABLE_COLUMN_MIN_SIZE = 80;
export const TABLE_COLUMN_MAX_SIZE = 640;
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
