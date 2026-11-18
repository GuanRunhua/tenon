import type { Header, ReactTable } from "@tanstack/react-table";

import type { TENON_TABLE_FEATURES } from "../../../constants/tenon-table.constants.ts";

// The leaf columns a header resizes; none when the header, or every leaf under it, cannot resize.
export function getResizableLeaves<Data extends { id: string }>(
  header: Header<typeof TENON_TABLE_FEATURES, Data>,
) {
  if (header.isPlaceholder || !header.column.getCanResize()) {
    return [];
  }
  return header
    .getLeafHeaders()
    .filter((leaf) => !leaf.subHeaders.length && leaf.column.getCanResize());
}

// One keyboard step: the leaves share `delta`, each starting from the width it shows.
export function resizeHeaderByKey<Data extends { id: string }>(
  table: ReactTable<typeof TENON_TABLE_FEATURES, Data>,
  leaves: Header<typeof TENON_TABLE_FEATURES, Data>[],
  getStartSize: (id: string, size: number) => number,
  delta: number,
) {
  table.setColumnSizing((previous) => ({
    ...previous,
    ...Object.fromEntries(
      leaves.map((leaf) => [
        leaf.column.id,
        getStartSize(leaf.column.id, leaf.column.getSize()) + delta / leaves.length,
      ]),
    ),
  }));
}
