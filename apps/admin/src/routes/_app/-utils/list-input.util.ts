import type { z } from "zod";

import type { ListInput, ListSearchOptions } from "#/routes/_app/-types/list-search.types.ts";
import type { ListPagination, SearchConfig } from "@tenon/contracts";

import { toInstantFilterTree } from "./filter-tree.util.ts";
import { createListSearchSchema } from "./list-search.util.ts";
import { getOrdinaryFilterValues, toOrdinaryFilterTree } from "./ordinary-filter.util.ts";

export function toListInput<Config extends SearchConfig>(
  search: unknown,
  config: Config,
): z.output<Config["offsetInput"]>;
export function toListInput<Config extends SearchConfig, Pagination extends ListPagination>(
  search: unknown,
  config: Config,
  options: ListSearchOptions<Pagination>,
): ListInput<Config, Pagination>;
// Both URL sources become one expression before the selected operation schema validates the request.
export function toListInput(
  search: unknown,
  config: SearchConfig,
  { pagination = "offset" }: ListSearchOptions<ListPagination> = {},
) {
  const parsed = createListSearchSchema(config, { pagination }).parse(search);
  const ordinary = toOrdinaryFilterTree(getOrdinaryFilterValues(parsed, config), config);
  if (!ordinary.success) {
    throw ordinary.error;
  }
  const tree = parsed.filter ?? ordinary.data;
  const input = {
    ...parsed,
    pagination,
    ...(tree ? { filter: toInstantFilterTree(tree, config.filters) } : {}),
  };
  return (pagination === "cursor" ? config.cursorInput : config.offsetInput).parse(input);
}
