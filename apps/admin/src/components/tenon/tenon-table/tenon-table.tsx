import type { ListPagination } from "@tenon/contracts";

import { TableView } from "./components/table-view/table-view.tsx";
import type { TenonTableDefinition, TenonTableProps } from "./types/tenon-table.types.ts";

export { createTableColumns } from "./factories/table-columns.factory.ts";
export { createReferenceSource } from "./factories/reference-source.factory.ts";
export type { TableColumnOptions } from "./factories/table-columns.factory.ts";
export { TENON_TABLE_FEATURES } from "./constants/tenon-table.constants.ts";
export type {
  TenonTableSettings,
  TenonTableSettingsProp,
  ReferenceOption,
  ReferenceSource,
  ReferenceSources,
  TableFilterLabels,
  TenonTableProps,
} from "./types/tenon-table.types.ts";

// Ordinary tables use the shared kit renderer without row-editing presentation overrides.
export function TenonTable<
  Definition extends TenonTableDefinition,
  Pagination extends ListPagination = "offset",
>(props: TenonTableProps<Definition, Pagination>) {
  return <TableView {...props} />;
}
