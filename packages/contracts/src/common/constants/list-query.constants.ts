export const PAGE_SIZE_OPTIONS = [20, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
export const KEYWORD_MAX_LENGTH = 100;
export const FILTER_TEXT_MAX_LENGTH = 100;
export const MAX_FILTER_RULES = 10;
export const LIST_PAGINATION = { OFFSET: "offset", CURSOR: "cursor" } as const;
export const VALUE_TYPES = {
  TEXT: "text",
  NUMBER: "number",
  DATE: "date",
  DATE_TIME: "dateTime",
  MONEY: "money",
  ENUM: "enum",
  BOOLEAN: "boolean",
  REFERENCE: "reference",
} as const;
export const FILTER_OPERATORS = {
  [VALUE_TYPES.TEXT]: ["contains", "doesNotContain", "=", "!=", "beginsWith", "endsWith"],
  [VALUE_TYPES.NUMBER]: ["=", "!=", "<", "<=", ">", ">=", "between"],
  [VALUE_TYPES.DATE_TIME]: ["<", "<=", ">", ">=", "between"],
  [VALUE_TYPES.ENUM]: ["=", "!=", "in", "notIn"],
  [VALUE_TYPES.BOOLEAN]: ["="],
  [VALUE_TYPES.REFERENCE]: ["in", "notIn"],
} as const;
export const NULL_OPERATORS = ["null", "notNull"] as const;
