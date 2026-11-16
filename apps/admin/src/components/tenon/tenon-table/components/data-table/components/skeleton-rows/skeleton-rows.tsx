import type { Column } from "@tanstack/react-table";

import { Skeleton } from "#/components/ui/skeleton.tsx";
import { TableBody, TableCell, TableRow } from "#/components/ui/table.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import type { TENON_TABLE_FEATURES } from "../../../../constants/tenon-table.constants.ts";
import { DENSITY_PADDING } from "../../constants/data-table.constants.ts";
import type { RowLayout } from "../../types/data-table.types.ts";
import {
  getColumnPresentation,
  getColumnStyle,
  getPinClass,
} from "../../utils/column-presentation.util.ts";

// Decorative pending cells follow native column layout without constructing response rows.
export function SkeletonRows<Data extends { id: string }>({
  columns,
  defaults,
  density,
  fillColumnId,
}: RowLayout & { columns: Column<typeof TENON_TABLE_FEATURES, Data>[] }) {
  return (
    <TableBody aria-hidden="true" className="animate-tn-loading-reveal">
      {[0, 1, 2, 3, 4].map((row) => (
        <TableRow key={row}>
          {columns.map((column) => (
            <TableCell
              key={column.id}
              className={cn(
                "overflow-hidden bg-(--tn-table-cell) px-4",
                DENSITY_PADDING[density],
                getPinClass(column),
                getColumnPresentation(column).className,
              )}
              style={column.id === fillColumnId ? undefined : getColumnStyle(column, defaults)}
            >
              <Skeleton
                className={cn(
                  "h-5 w-3/4 motion-reduce:animate-none",
                  getColumnPresentation(column).align === "end" && "ms-auto",
                )}
              />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </TableBody>
  );
}
