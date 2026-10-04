export const PAGE_SIZE_OPTIONS = [20, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
export const KEYWORD_MAX_LENGTH = 100;
export const FILTER_TEXT_MAX_LENGTH = 100;
export const MAX_FILTER_RULES = 10;
export const LIST_PAGINATION = { OFFSET: "offset", CURSOR: "cursor" } as const;
export const FILTER_FIELD_TYPES = {
  TEXT: "text",
  NUMBER: "number",
  DATE: "date",
  ENUM: "enum",
  BOOLEAN: "boolean",
} as const;
export const FILTER_OPERATORS = {
  [FILTER_FIELD_TYPES.TEXT]: ["contains", "doesNotContain", "=", "!=", "beginsWith", "endsWith"],
  [FILTER_FIELD_TYPES.NUMBER]: ["=", "!=", "<", "<=", ">", ">=", "between"],
  [FILTER_FIELD_TYPES.DATE]: ["<", "<=", ">", ">=", "between"],
  [FILTER_FIELD_TYPES.ENUM]: ["=", "!=", "in", "notIn"],
  [FILTER_FIELD_TYPES.BOOLEAN]: ["="],
} as const;
export const NULL_OPERATORS = ["null", "notNull"] as const;
