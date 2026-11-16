import type { ReactTable } from "@tanstack/react-table";
import type { ReactNode } from "react";

import { TableHeader, TableRow } from "#/components/ui/table.tsx";

import type { TENON_TABLE_FEATURES } from "../../../../constants/tenon-table.constants.ts";
import type { TableSettingsDefaults } from "../../../../utils/table-settings.util.ts";
import { HeaderCell } from "./components/header-cell/header-cell.tsx";

type DataTableHeaderProps<Data extends { id: string }> = {
  table: ReactTable<typeof TENON_TABLE_FEATURES, Data>;
  defaults: TableSettingsDefaults;
  sortFields: readonly string[];
  sort: string | undefined;
  defaultSort: string;
  onSortChange: (sort: string | undefined) => void;
  quickFilters?: ReadonlyMap<string, ReactNode>;
  fillsHeight: boolean;
  fillColumnId?: string;
  getStartSize: (id: string, size: number) => number;
};
// One header row per native header group, sticky while the table fills its height.
export function DataTableHeader<Data extends { id: string }>({
  table,
  defaults,
  sortFields,
  sort,
  defaultSort,
  onSortChange,
  quickFilters,
  fillsHeight,
  fillColumnId,
  getStartSize,
}: DataTableHeaderProps<Data>) {
  return (
    <TableHeader className={fillsHeight ? "sticky top-0 z-20" : undefined}>
      {table.getHeaderGroups().map((group) => (
        <TableRow key={group.id}>
          {group.headers.map((header, index) => (
            <HeaderCell
              key={header.id}
              table={table}
              header={header}
              defaults={defaults}
              sortFields={sortFields}
              sort={sort}
              defaultSort={defaultSort}
              onSortChange={onSortChange}
              quickFilter={quickFilters?.get(header.column.id)}
              fillsHeight={fillsHeight}
              fillColumnId={fillColumnId}
              isLast={index === group.headers.length - 1}
              getStartSize={getStartSize}
            />
          ))}
        </TableRow>
      ))}
    </TableHeader>
  );
}
