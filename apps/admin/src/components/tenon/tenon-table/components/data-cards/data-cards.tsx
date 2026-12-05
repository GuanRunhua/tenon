import { FlexRender, useTable } from "@tanstack/react-table";
import type { Cell, Column, ColumnDef, Row } from "@tanstack/react-table";
import { memo, useContext, useId, useMemo } from "react";
import type { ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";

import { Skeleton } from "#/components/ui/skeleton.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import { TENON_TABLE_FEATURES } from "../../constants/tenon-table.constants.ts";
import { useTableRowFeedback } from "../../hooks/use-table-actions-context.ts";
import type { useTableSettings } from "../../hooks/use-table-settings.ts";
import { openRowOnClick } from "../../utils/row-open.util.ts";
import { DataRegion } from "../data-region/data-region.tsx";
import {
  TableCellContent,
  TableEditedRowContext,
} from "../table-cell-content/table-cell-content.tsx";
import { ValueCell } from "../value-cell/value-cell.tsx";

type DataCardsProps<Data extends { id: string }> = {
  items: readonly Data[];
  columns: ColumnDef<typeof TENON_TABLE_FEATURES, Data>[];
  isFetching: boolean;
  isPending: boolean;
  isPaused: boolean;
  // Already checked against the table configuration's contract; undefined inherits.
  loadingDelayMs?: number;
  empty: ReactNode;
  settings: Pick<ReturnType<typeof useTableSettings>, "value" | "defaults">;
  focusRef?: Ref<HTMLDivElement>;
  label?: string;
  fillsHeight?: boolean;
  temporarilyVisibleColumnIds?: readonly string[];
  onRowOpen?: (row: Data) => void;
};
const LIST_CLASSES =
  "grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] content-start gap-2 px-4 pt-1 pb-4 md:gap-3";
const CARD_CLASSES = "h-full rounded-xl border bg-(--tn-table-cell) pt-1 pe-1 pb-3 ps-4";
const HEAD_CLASSES = "flex min-h-tn-touch items-center gap-2";
const TITLE_CLASSES = "min-w-0 flex-1 truncate text-sm font-semibold";
const FIELDS_CLASSES = "grid grid-cols-[minmax(5.25rem,34%)_1fr] gap-x-3 gap-y-1.5 pe-3";
// Each field spans both tracks, so its own term and value still align with every other field's.
// A row editor brings its own visible label, so its field drops the term and spans both tracks.
const FIELD_CLASSES =
  "col-span-2 grid grid-cols-subgrid has-[[data-slot=editable-table-field]]:[&>dd]:col-span-2 has-[[data-slot=editable-table-field]]:[&>dt]:hidden";

// One card per record from the table's columns, in the table's visible order without its pins.
export function DataCards<Data extends { id: string }>({
  items,
  columns,
  isFetching,
  isPending,
  isPaused,
  loadingDelayMs,
  empty,
  settings,
  focusRef,
  label,
  fillsHeight = false,
  temporarilyVisibleColumnIds,
  onRowOpen,
}: DataCardsProps<Data>) {
  // A row can reveal configured editor columns without ever changing saved preferences.
  const renderedHidden = useMemo(
    () => settings.value.hidden.filter((id) => !temporarilyVisibleColumnIds?.includes(id)),
    [settings.value.hidden, temporarilyVisibleColumnIds],
  );
  const { order, pinning } = settings.value;
  const columnOrder = [
    ...pinning.start,
    ...order.filter((id) => !pinning.start.includes(id) && !pinning.end.includes(id)),
    ...pinning.end,
  ];
  // Column types bind every kit feature; only visibility and order state reach this table.
  const table = useTable({
    features: TENON_TABLE_FEATURES,
    columns,
    data: items,
    getRowId: (row) => row.id,
    defaultColumn: { cell: ValueCell },
    state: {
      columnOrder,
      columnVisibility: Object.fromEntries(
        settings.defaults.columns.map(({ id }) => [id, !renderedHidden.includes(id)]),
      ),
    },
  });
  const visible = table
    .getVisibleLeafColumns()
    .filter((column) => column.columnDef.meta?.card !== "hidden");
  const titleColumnId = (
    visible.find((column) => column.columnDef.meta?.card === "title") ??
    visible.find((column) => column.accessorFn)
  )?.id;
  const fields = visible.filter((column) => column.accessorFn && column.id !== titleColumnId);
  const layoutKey = JSON.stringify([columnOrder, renderedHidden]);
  const rows = table.getRowModel().rows;
  const isBusy = !isPaused && (isPending || isFetching);
  let content: ReactNode = (
    <CardList
      rows={rows}
      columns={columns}
      layoutKey={layoutKey}
      titleColumnId={titleColumnId}
      onRowOpen={onRowOpen}
    />
  );
  if (isBusy && rows.length === 0) {
    content = <SkeletonCards fields={fields} />;
  } else if (rows.length === 0) {
    content = isPaused ? null : empty;
  }
  return (
    <DataRegion
      isBusy={isBusy}
      hasProgress={!isPaused && isFetching && rows.length > 0}
      loadingDelayMs={loadingDelayMs}
      focusRef={focusRef}
      label={label}
      className={cn(
        // A bounded card scrolls its cards within, under the progress bar.
        fillsHeight &&
          "flex min-h-0 flex-1 flex-col *:data-[slot=table-cards]:min-h-0 *:data-[slot=table-cards]:flex-1 *:data-[slot=table-cards]:overflow-y-auto",
      )}
    >
      {content}
    </DataRegion>
  );
}

function CardList<Data extends { id: string }>({
  rows,
  columns,
  layoutKey,
  titleColumnId,
  onRowOpen,
}: {
  rows: Row<typeof TENON_TABLE_FEATURES, Data>[];
  columns: readonly ColumnDef<typeof TENON_TABLE_FEATURES, Data>[];
  layoutKey: string;
  titleColumnId: string | undefined;
  onRowOpen?: (row: Data) => void;
}) {
  // TanStack Table's row and cell instances read the live column order and visibility, which
  // `layoutKey` only signals; React Compiler would keep the first cells.
  "use no memo";
  return (
    <ul data-slot="table-cards" className={LIST_CLASSES}>
      {rows.map((row) => (
        <DataCard
          key={row.id}
          rowId={row.id}
          dependencies={[row.original, row.index, columns, layoutKey, titleColumnId, onRowOpen]}
          renderCard={(titleId, editHeading) =>
            renderCard(row, titleColumnId, titleId, editHeading)
          }
          onOpen={onRowOpen && (() => onRowOpen(row.original))}
        />
      ))}
    </ul>
  );
}
// One card. As a table row, it renders again only when a value in `dependencies` changes, and
// flash, busy and editing state reach it through its own subscriptions.
const DataCard = memo(
  function DataCard({
    rowId,
    renderCard,
    onOpen,
  }: {
    rowId: string;
    dependencies: readonly unknown[];
    renderCard: (titleId: string, editHeading?: string) => ReactNode;
    onOpen?: () => void;
  }) {
    // `renderCard` reads TanStack's live row and cell instances, as `CardList` does.
    "use no memo";
    const titleId = useId();
    const { t } = useTranslation(["common"]);
    const isEdited = useContext(TableEditedRowContext) === rowId;
    return (
      <CardItem rowId={rowId} titleId={titleId} isEdited={isEdited} onOpen={onOpen}>
        {renderCard(titleId, isEdited ? t("table.editRecord") : undefined)}
      </CardItem>
    );
  },
  (before, after) =>
    before.rowId === after.rowId &&
    before.dependencies.length === after.dependencies.length &&
    before.dependencies.every((value, index) => Object.is(value, after.dependencies[index])),
);
// The title and display cells head the card; the other data cells follow as labelled fields. An
// edited card is a form in reading order: its heading, every field from the title on, then the
// display cells (the row's Cancel and Save) under them.
function renderCard<Data extends { id: string }>(
  row: Row<typeof TENON_TABLE_FEATURES, Data>,
  titleColumnId: string | undefined,
  titleId: string,
  editHeading: string | undefined,
) {
  const cells = row
    .getVisibleCells()
    .filter((cell) => cell.column.columnDef.meta?.card !== "hidden");
  const title = cells.find((cell) => cell.column.id === titleColumnId);
  const fields = cells.filter((cell) => cell.column.accessorFn && cell !== title);
  const display = cells.filter((cell) => !cell.column.accessorFn && cell !== title);
  if (editHeading !== undefined) {
    return (
      <>
        <div className={HEAD_CLASSES}>
          <div id={titleId} className={TITLE_CLASSES}>
            {editHeading}
          </div>
        </div>
        {renderFields(title ? [title, ...fields] : fields)}
        <div data-slot="table-card-actions" className="grid gap-2 pe-3 pt-3">
          {display.map((cell) => (
            <div key={cell.id}>{renderContent(cell)}</div>
          ))}
        </div>
      </>
    );
  }
  return (
    <>
      <div className={HEAD_CLASSES}>
        <div id={titleId} className={TITLE_CLASSES}>
          {title && renderContent(title)}
        </div>
        {display.map((cell) => (
          <div key={cell.id} className="shrink-0">
            {renderContent(cell)}
          </div>
        ))}
      </div>
      {renderFields(fields)}
    </>
  );
}
function renderFields<Data extends { id: string }>(
  fields: Cell<typeof TENON_TABLE_FEATURES, Data>[],
) {
  return (
    fields.length > 0 && (
      <dl className={FIELDS_CLASSES}>
        {fields.map((cell) => (
          <div key={cell.id} className={FIELD_CLASSES}>
            <dt className="text-sm text-muted-foreground">{getLabel(cell.column)}</dt>
            {/* Text values truncate to one line in the table and wrap to two here. */}
            <dd className="min-w-0 text-sm [&_.truncate]:line-clamp-2 [&_.truncate]:whitespace-normal">
              {renderContent(cell)}
            </dd>
          </div>
        ))}
      </dl>
    )
  );
}
// Every value renders as in the table, so a kit workflow can replace its content per cell.
function renderContent<Data extends { id: string }>(cell: Cell<typeof TENON_TABLE_FEATURES, Data>) {
  return (
    <TableCellContent rowId={cell.row.id} columnId={cell.column.id}>
      <FlexRender cell={cell} />
    </TableCellContent>
  );
}
// The name ValueCell gives its column.
function getLabel<Data extends { id: string }>(column: Column<typeof TENON_TABLE_FEATURES, Data>) {
  const header = column.columnDef.header;
  return (typeof header === "string" ? header : column.columnDef.meta?.label) ?? column.id;
}
// Flash subscriptions remain at the card boundary, as at a table row's.
function CardItem({
  rowId,
  titleId,
  isEdited,
  onOpen,
  children,
}: {
  rowId: string;
  titleId: string;
  isEdited: boolean;
  onOpen?: () => void;
  children: ReactNode;
}) {
  const { isFlashing } = useTableRowFeedback(rowId);
  return (
    <li>
      {/* Delegates clicks bubbling from the card; its chevron button is the keyboard path. */}
      <div
        role="presentation"
        className="h-full"
        onClick={onOpen && ((event) => openRowOnClick(event, onOpen))}
      >
        <article
          aria-labelledby={titleId}
          data-slot="table-card-item"
          className={cn(
            CARD_CLASSES,
            // As a table row, the card is the hover group its chevron tints with.
            onOpen && "group cursor-pointer hover:bg-muted",
            isFlashing && "table-row-flash",
            // An outline, since appearance recipes repaint a card's border and shadow.
            isEdited && "outline-2 -outline-offset-1 outline-primary",
          )}
        >
          {children}
        </article>
      </div>
    </li>
  );
}
// Decorative pending cards with the real field labels, revealed after the loading delay.
function SkeletonCards<Data extends { id: string }>({
  fields,
}: {
  fields: Column<typeof TENON_TABLE_FEATURES, Data>[];
}) {
  return (
    <ul
      data-slot="table-cards"
      aria-hidden="true"
      className={cn(LIST_CLASSES, "animate-tn-loading-reveal")}
    >
      {[0, 1, 2].map((item) => (
        <li key={item} data-slot="table-card-item" className={CARD_CLASSES}>
          <div className={HEAD_CLASSES}>
            <Skeleton className="h-5 w-1/2 motion-reduce:animate-none" />
          </div>
          {fields.length > 0 && (
            <dl className={FIELDS_CLASSES}>
              {fields.map((column) => (
                <div key={column.id} className={FIELD_CLASSES}>
                  <dt className="text-sm text-muted-foreground">{getLabel(column)}</dt>
                  <dd>
                    <Skeleton className="h-5 w-3/4 motion-reduce:animate-none" />
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </li>
      ))}
    </ul>
  );
}
