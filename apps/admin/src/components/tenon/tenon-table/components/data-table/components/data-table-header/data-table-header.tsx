import type { Header, ReactTable } from "@tanstack/react-table";
import { useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";

import { TableHeader, TableRow } from "#/components/ui/table.tsx";

import type { TENON_TABLE_FEATURES } from "../../../../constants/tenon-table.constants.ts";
import type {
  ReconciledTableSettings,
  TableSettingsDefaults,
} from "../../../../utils/table-settings.util.ts";
import { getResizableLeaves, resizeHeaderByKey } from "../../utils/column-resize.util.ts";
import { HeaderCell } from "./components/header-cell/header-cell.tsx";

type TableHeaderCell<Data extends { id: string }> = Header<typeof TENON_TABLE_FEATURES, Data>;
type DataTableHeaderProps<Data extends { id: string }> = {
  table: ReactTable<typeof TENON_TABLE_FEATURES, Data>;
  defaults: TableSettingsDefaults;
  sortFields: readonly string[];
  sort: string | undefined;
  defaultSort: string;
  onSortChange: (sort: string | undefined) => void;
  quickFilters?: ReadonlyMap<string, ReactNode>;
  quickFiltersDisabled?: boolean;
  fillsHeight: boolean;
  fillColumnId?: string;
  getStartSize: (id: string, size: number) => number;
  savedPinning: ReconciledTableSettings["pinning"];
  appliedPinning: ReconciledTableSettings["pinning"];
  onPin: (id: string, side: "start" | "end" | false) => void;
  canChangeColumns: boolean;
  canShowPinItems: boolean;
};
// One header row per native header group, sticky while the table fills its height. The header is
// one Tab stop: each header has at most one focus target, and arrow keys move between them.
export function DataTableHeader<Data extends { id: string }>({
  table,
  defaults,
  sortFields,
  sort,
  defaultSort,
  onSortChange,
  quickFilters,
  quickFiltersDisabled = false,
  fillsHeight,
  fillColumnId,
  getStartSize,
  savedPinning,
  appliedPinning,
  onPin,
  canChangeColumns,
  canShowPinItems,
}: DataTableHeaderProps<Data>) {
  // TanStack's header and column instances read live resizability, which the props only signal;
  // React Compiler would keep the first targets.
  "use no memo";
  const [activeHeaderId, setActiveHeaderId] = useState<string>();
  const rows = table.getHeaderGroups();
  function canFilter(header: TableHeaderCell<Data>) {
    return (
      !header.isPlaceholder &&
      !header.subHeaders.length &&
      quickFilters?.has(header.column.id) === true &&
      !quickFiltersDisabled
    );
  }
  // A leaf header with visible content has a column menu when one of its groups applies; the
  // result names the pin and hide groups. TanStack gives every column a header renderer, which
  // shows nothing for a display column, such as Actions, that names no header of its own.
  function getMenu(header: TableHeaderCell<Data>) {
    const { column } = header;
    const columnDefaults = defaults.columns.find((item) => item.id === column.id);
    const canPin = columnDefaults?.canPin === true && canChangeColumns && canShowPinItems;
    const canHide = columnDefaults?.canHide === true && canChangeColumns;
    const hasContent =
      column.accessorFn !== undefined ||
      (typeof column.columnDef.header === "string" && column.columnDef.header !== "");
    const hasItems = sortFields.includes(column.id) || canPin || canHide;
    return !header.isPlaceholder && !header.subHeaders.length && hasContent && hasItems
      ? { canPin, canHide }
      : undefined;
  }
  // A header's one focus target: its sort button, else its enabled quick filter, else the cell
  // itself when it resizes or has a column menu. A header without one is skipped.
  function getTarget(header: TableHeaderCell<Data>) {
    if (header.isPlaceholder) {
      return undefined;
    }
    if (sortFields.includes(header.column.id)) {
      return "sort";
    }
    if (canFilter(header)) {
      return "filter";
    }
    return getResizableLeaves(header).length || getMenu(header) ? "cell" : undefined;
  }
  // Tab returns to the header last used while it has a target, else to the first target of the
  // lowest row that has one.
  const tabStop =
    rows
      .flatMap((row) => row.headers)
      .find((header) => header.id === activeHeaderId && getTarget(header)) ??
    rows
      .toReversed()
      .flatMap((row) => row.headers)
      .find((header) => getTarget(header));
  // Capture, because a quick filter's menu trigger stops ↑/↓ itself.
  function handleKeyDownCapture(event: KeyboardEvent<HTMLTableSectionElement>) {
    const { currentTarget: section, target, key, altKey, shiftKey } = event;
    const rowIndex = rows.findIndex((row) =>
      row.headers.some((header) => header.id === activeHeaderId),
    );
    const row = rows[rowIndex];
    const current = row?.headers.find((header) => header.id === activeHeaderId);
    // Portalled filter popups bubble through React to here; only keys from the header count.
    if (
      !row ||
      !current ||
      !(target instanceof Node) ||
      !section.contains(target) ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return;
    }
    // One table row per header group and one cell per header.
    function getCell(index: number, header: TableHeaderCell<Data>) {
      return section.rows.item(index)?.cells.item(rows[index]?.headers.indexOf(header) ?? -1);
    }
    // Focus a header's target, then show its whole cell when it fits and the target always.
    function focusHeader(index: number, header: TableHeaderCell<Data> | undefined) {
      const cell = header && getCell(index, header);
      if (!header || !cell) {
        return;
      }
      const kind = getTarget(header);
      const element =
        kind === "cell"
          ? cell
          : cell.querySelector<HTMLElement>(
              kind === "sort" ? "[data-header-sort]" : "[data-header-filter] button",
            );
      element?.focus({ preventScroll: true });
      cell.scrollIntoView({ block: "nearest", inline: "nearest" });
      element?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    const candidates = row.headers.filter((header) => getTarget(header));
    const at = candidates.indexOf(current);
    const leafId = current.getLeafHeaders()[0]?.column.id;
    // ↑/↓ land on the header in that row that covers this header's first leaf column.
    function getCovering(index: number) {
      return rows[index]?.headers.find(
        (header) =>
          getTarget(header) && header.getLeafHeaders().some((leaf) => leaf.column.id === leafId),
      );
    }
    switch (key) {
      case "ArrowLeft":
      case "ArrowRight": {
        const direction = key === "ArrowLeft" ? -1 : 1;
        if (altKey) {
          const delta = direction * (shiftKey ? 32 : 8);
          resizeHeaderByKey(table, getResizableLeaves(current), getStartSize, delta);
        } else {
          focusHeader(rowIndex, candidates[at + direction]);
        }
        break;
      }
      case "Home":
        focusHeader(rowIndex, candidates[0]);
        break;
      case "End":
        focusHeader(rowIndex, candidates.at(-1));
        break;
      case "ArrowUp":
        focusHeader(rowIndex - 1, getCovering(rowIndex - 1));
        break;
      case "ArrowDown":
        if (altKey) {
          getCell(rowIndex, current)
            ?.querySelector<HTMLButtonElement>("[data-header-filter] button:enabled")
            ?.click();
        } else {
          focusHeader(rowIndex + 1, getCovering(rowIndex + 1));
        }
        break;
      case "Enter":
      case " ":
        // Buttons act natively; a cell target has no action.
        if (target !== getCell(rowIndex, current)) {
          return;
        }
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  }
  return (
    <TableHeader
      className={fillsHeight ? "sticky top-0 z-20" : undefined}
      onKeyDownCapture={handleKeyDownCapture}
    >
      {rows.map((group) => (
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
              target={getTarget(header)}
              targetTabIndex={header === tabStop ? 0 : -1}
              canFilter={canFilter(header)}
              onFocus={() => setActiveHeaderId(header.id)}
              fillsHeight={fillsHeight}
              fillColumnId={fillColumnId}
              isLast={index === group.headers.length - 1}
              getStartSize={getStartSize}
              savedPinning={savedPinning}
              appliedPinning={appliedPinning}
              onPin={onPin}
              menu={getMenu(header)}
            />
          ))}
        </TableRow>
      ))}
    </TableHeader>
  );
}
