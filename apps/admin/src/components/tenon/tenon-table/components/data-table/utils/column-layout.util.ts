import type { TableSettingsDefaults } from "../../../utils/table-settings.util.ts";

// The one unpinned column whose `<col>` has no width, so fixed layout gives it the leftover width:
// an explicit `meta.fill`, else the widest declared data column (first on ties), else the last
// unpinned column. Pinned columns keep exact widths for their sticky offsets.
export function getFillColumnId(
  defaults: TableSettingsDefaults,
  visibleIds: readonly string[],
  pinning: { start: readonly string[]; end: readonly string[] },
) {
  const unpinned = visibleIds
    .filter((id) => !pinning.start.includes(id) && !pinning.end.includes(id))
    .flatMap((id) => defaults.columns.filter((column) => column.id === id));
  const widest = unpinned
    .filter((column) => column.isData)
    .reduce<(typeof unpinned)[number] | undefined>(
      (current, column) => (current && current.size >= column.size ? current : column),
      undefined,
    );
  return (unpinned.find((column) => column.fill) ?? widest ?? unpinned.at(-1))?.id;
}
