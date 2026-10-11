import type { z } from "zod";

import type {
  FilterTree,
  ListPagination,
  SearchCapabilityKey,
  SearchConfig,
  VALUE_TYPES,
} from "@tenon/contracts";

export type CalendarRange = { from?: string; to?: string };
export type OrdinaryFilterValue = string | number | boolean | readonly string[] | CalendarRange;
type FieldValue<
  Config extends SearchConfig,
  Key extends Extract<keyof Config["fields"], string>,
> = Config["filters"][Key]["type"] extends typeof VALUE_TYPES.DATE_TIME
  ? CalendarRange
  : Config["filters"][Key]["type"] extends typeof VALUE_TYPES.NUMBER
    ? number
    : Config["filters"][Key]["type"] extends typeof VALUE_TYPES.BOOLEAN
      ? boolean
      : Config["filters"][Key]["type"] extends typeof VALUE_TYPES.ENUM
        ? readonly Extract<
            NonNullable<z.output<Config["item"]>[Extract<Key, keyof z.output<Config["item"]>>]>,
            string
          >[]
        : Config["filters"][Key]["type"] extends typeof VALUE_TYPES.REFERENCE
          ? readonly string[]
          : string;
export type OrdinaryFilterValues<Config extends SearchConfig> = {
  [Key in SearchCapabilityKey<Config["fields"], "search">]?: FieldValue<Config, Key>;
};
type FlatFields<Config extends SearchConfig> = {
  [
    Key in SearchCapabilityKey<
      Config["fields"],
      "search"
    > as Config["filters"][Key]["type"] extends typeof VALUE_TYPES.DATE_TIME ? never : Key
  ]?: Config["filters"][Key]["type"] extends typeof VALUE_TYPES.ENUM
    ?
        | Extract<
            NonNullable<z.output<Config["item"]>[Extract<Key, keyof z.output<Config["item"]>>]>,
            string
          >
        | readonly Extract<
            NonNullable<z.output<Config["item"]>[Extract<Key, keyof z.output<Config["item"]>>]>,
            string
          >[]
    : Config["filters"][Key]["type"] extends typeof VALUE_TYPES.REFERENCE
      ? string | readonly string[]
      : FieldValue<Config, Key>;
} & {
  [
    Key in SearchCapabilityKey<
      Config["fields"],
      "search"
    > as Config["filters"][Key]["type"] extends typeof VALUE_TYPES.DATE_TIME
      ? `${Key}.from` | `${Key}.to`
      : never
  ]?: string;
};
export type ListSearch<
  Config extends SearchConfig,
  Pagination extends ListPagination = "offset",
> = FlatFields<Config> & {
  q?: string;
  sort?: Config["sort"][number] | `-${Config["sort"][number]}`;
  pageSize?: number;
  filter?: FilterTree<Config["filters"]>;
} & (Pagination extends "cursor"
    ? { after?: string; before?: string; page?: never }
    : { page?: number; after?: never; before?: never });
export type ListSearchOptions<Pagination extends ListPagination> = {
  pagination?: Pagination;
  syncToUrl?: boolean;
};
export type ListInput<Config extends SearchConfig, Pagination extends ListPagination> = z.output<
  Pagination extends "cursor" ? Config["cursorInput"] : Config["offsetInput"]
>;
