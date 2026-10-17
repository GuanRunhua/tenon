import type { QueryKey } from "@tanstack/react-query";

import type { TableConfig } from "#/routes/_app/-types/table-config.types.ts";
import { createListSearchSchema } from "#/routes/_app/-utils/list-search.util.ts";
import type { ListPagination, SearchConfig } from "@tenon/contracts";

export function defineTableConfig<Config extends SearchConfig, Key extends QueryKey>(
  searchConfig: Config,
  options: {
    pagination?: "offset";
    queryOptions: TableConfig<Config, "offset", Key>["queryOptions"];
  },
): TableConfig<Config, "offset", Key>;
export function defineTableConfig<Config extends SearchConfig, Key extends QueryKey>(
  searchConfig: Config,
  options: {
    pagination: "cursor";
    queryOptions: TableConfig<Config, "cursor", Key>["queryOptions"];
  },
): TableConfig<Config, "cursor", Key>;
// Each list states its pagination mode once, here; routes, the controller and the table read it
// from the binding. An omitted mode is offset, and the URL schema is built once per list.
export function defineTableConfig(
  searchConfig: SearchConfig,
  {
    pagination = "offset",
    queryOptions,
  }: { pagination?: ListPagination; queryOptions: TableConfig["queryOptions"] },
): TableConfig {
  return {
    searchConfig,
    pagination,
    searchSchema: createListSearchSchema(searchConfig, { pagination }),
    queryOptions,
  };
}
