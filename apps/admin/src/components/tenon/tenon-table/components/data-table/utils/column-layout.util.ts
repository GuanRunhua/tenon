import type { ColumnSizingState } from "@tanstack/react-table";

import type {
  ReconciledTableSettings,
  TableSettingsDefaults,
} from "../../../utils/table-settings.util.ts";

// Allocate bounded surplus without changing preferences or shrinking narrow-screen columns.
export function getTableColumnSizes(
  defaults: TableSettingsDefaults,
  settings: ReconciledTableSettings,
  width: number,
  resized: readonly string[] = settings.resized,
): ColumnSizingState {
  const sizes = { ...settings.sizes };
  const visible = defaults.columns
    .filter((column) => !settings.hidden.includes(column.id))
    .map((column) => ({ ...column, grow: settings.grow[column.id] ?? column.grow }));
  let surplus = width - visible.reduce((sum, column) => sum + (sizes[column.id] ?? column.size), 0);
  let growing = visible.filter(
    (column) =>
      column.grow > 0 &&
      !resized.includes(column.id) &&
      !settings.pinning.start.includes(column.id) &&
      !settings.pinning.end.includes(column.id),
  );
  while (surplus > 0 && growing.length) {
    // Normalize first so valid large weights cannot overflow the proportional allocation.
    const maxWeight = growing.reduce((maximum, column) => Math.max(maximum, column.grow), 0);
    const weight = growing.reduce((sum, column) => sum + column.grow / maxWeight, 0);
    let allocated = 0;
    for (const column of growing) {
      const size = sizes[column.id] ?? column.size;
      const growth = Math.min(
        column.maxSize - size,
        (surplus * (column.grow / maxWeight)) / weight,
      );
      sizes[column.id] = size + growth;
      allocated += growth;
    }
    if (allocated <= 0) {
      break;
    }
    surplus -= allocated;
    growing = growing.filter((column) => (sizes[column.id] ?? column.size) < column.maxSize);
  }
  return sizes;
}

// Each column's width within its bounds, as TanStack reports it, and the visible columns' total.
export function getBoundedColumnSizes(
  defaults: TableSettingsDefaults,
  hidden: readonly string[],
  sizes: ColumnSizingState,
) {
  const bounded = defaults.columns.map((column) => ({
    id: column.id,
    size: Math.min(Math.max(sizes[column.id] ?? column.size, column.minSize), column.maxSize),
  }));
  const total = bounded
    .filter((column) => !hidden.includes(column.id))
    .reduce((sum, column) => sum + column.size, 0);
  return { bounded, total };
}
