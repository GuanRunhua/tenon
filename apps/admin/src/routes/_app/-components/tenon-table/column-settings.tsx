import { Popover } from "@base-ui/react/popover";
import { RiLayoutColumnLine, RiMoreLine } from "@remixicon/react";
import type { CellData, ColumnDef, RowData } from "@tanstack/react-table";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import type { TENON_TABLE_FEATURES } from "./constants/tenon-table.constants.ts";
import type { useTableSettings } from "./hooks/use-table-settings.ts";
import { getColumnLabels } from "./utils/column-labels.util.ts";
import { pinTableColumn } from "./utils/table-settings.util.ts";

const SECTIONS = ["start", "center", "end"] as const;
type PinSection = (typeof SECTIONS)[number];
type ColumnSettingsProps<Row extends RowData, Value extends CellData> = {
  columns: readonly ColumnDef<typeof TENON_TABLE_FEATURES, Row, Value>[];
  settings: ReturnType<typeof useTableSettings>;
  isCapped: boolean;
};
// The panel edits saved choices; temporary mobile/capped pins affect only the grid.
export function ColumnSettings<Row extends RowData, Value extends CellData>({
  columns,
  settings,
  isCapped,
}: ColumnSettingsProps<Row, Value>) {
  const { t } = useTranslation(["common"]);
  const panelId = useId();
  const [announcement, setAnnouncement] = useState({ text: "", sequence: 0 });
  const labels = getColumnLabels(columns);
  const value = settings.value;
  const sections = {
    start: value.pinning.start,
    center: value.order.filter(
      (id) => !value.pinning.start.includes(id) && !value.pinning.end.includes(id),
    ),
    end: value.pinning.end,
  };
  // Label renderers stay opaque; explicit metadata or the id names non-string headings.
  function label(id: string) {
    return labels.get(id)?.label ?? id;
  }
  // Replacing the child also announces repeated moves in the same direction.
  function announce(text: string) {
    setAnnouncement((previous) => ({ text, sequence: previous.sequence + 1 }));
  }
  // Menu moves stay inside a section; unpinned moves update the independent manual order.
  function move(id: string, section: PinSection, direction: -1 | 1) {
    const ids = sections[section];
    const neighbor = ids[ids.indexOf(id) + direction];
    if (!neighbor) {
      return;
    }
    const order = [...(section === "center" ? value.order : ids)];
    const currentIndex = order.indexOf(id);
    const nextIndex = order.indexOf(neighbor);
    order[currentIndex] = neighbor;
    order[nextIndex] = id;
    settings.update(
      section === "center"
        ? { ...value, order }
        : { ...value, pinning: { ...value.pinning, [section]: order } },
    );
    announce(
      t(direction === -1 ? "table.columns.movedUp" : "table.columns.movedDown", {
        column: label(id),
      }),
    );
  }
  // Cross-section pin actions insert at the inner edge and leave manual order intact.
  function pin(id: string, side: "start" | "end" | false) {
    settings.update(pinTableColumn(value, id, side));
    let key: "table.columns.pinnedStart" | "table.columns.pinnedEnd" | "table.columns.unpinned" =
      "table.columns.unpinned";
    if (side === "start") {
      key = "table.columns.pinnedStart";
    }
    if (side === "end") {
      key = "table.columns.pinnedEnd";
    }
    announce(t(key, { column: label(id) }));
  }
  return (
    <>
      <Tooltip>
        <Popover.Root>
          <TooltipTrigger
            render={
              <Popover.Trigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={t("table.columns.title")}
                    className="size-9 shrink-0 p-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring pointer-coarse:size-11"
                  />
                }
              />
            }
          >
            <RiLayoutColumnLine aria-hidden="true" />
          </TooltipTrigger>
          <Popover.Portal>
            <Popover.Positioner align="end" sideOffset={8} className="z-50 outline-none">
              <Popover.Popup
                className={cn(
                  // Match the incumbent popover surface; keep long panels within the viewport.
                  "max-h-[min(70dvh,560px)] w-[min(360px,calc(100vw-32px))] overflow-y-auto rounded-lg bg-popover p-4 text-popover-foreground shadow-md ring-1 ring-foreground/10",
                  // Use real outlines for focus and the system-colour boundary.
                  "outline-none focus-visible:outline-2 focus-visible:outline-ring forced-colors:outline-1 forced-colors:outline-[CanvasText] forced-colors:outline-solid",
                )}
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <Popover.Title className="text-sm font-medium">
                    {t("table.columns.title")}
                  </Popover.Title>
                  <div className="flex flex-wrap gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-9 px-2 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:h-11"
                      disabled={value.hidden.length === 0}
                      onClick={() => settings.update({ ...value, hidden: [] })}
                    >
                      {t("table.columns.showAll")}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-9 px-2 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:h-11"
                      onClick={settings.reset}
                    >
                      {t("table.columns.reset")}
                    </Button>
                  </div>
                </div>
                {!settings.desktop && (
                  <p className="mb-3 text-sm text-muted-foreground">
                    {t("table.columns.mobileNote")}
                  </p>
                )}
                {isCapped && (
                  <p className="mb-3 text-sm text-muted-foreground">{t("table.columns.capNote")}</p>
                )}
                <div className="space-y-4">
                  {SECTIONS.map((section) => (
                    <section
                      key={section}
                      data-column-section={section}
                      aria-label={t(`table.columns.${section}`)}
                    >
                      <h3 className="mb-2 text-xs font-medium text-muted-foreground">
                        {t(`table.columns.${section}`)}
                      </h3>
                      <ul className="space-y-1">
                        {sections[section].map((id, index) => {
                          const column = settings.defaults.columns.find((entry) => entry.id === id);
                          if (!column) {
                            return null;
                          }
                          // An explicit text label avoids the native wrapper including the control and note.
                          const labelId = `${panelId}-column-${settings.defaults.columns.indexOf(column)}`;
                          return (
                            <li
                              key={id}
                              data-column-id={id}
                              className="relative flex min-h-10 items-center gap-2 rounded-md pointer-coarse:min-h-11"
                            >
                              <label className="flex min-w-0 flex-1 items-center gap-2 pointer-coarse:min-h-11">
                                <Checkbox
                                  aria-labelledby={labelId}
                                  aria-describedby={
                                    column.canHide ? undefined : `${labelId}-description`
                                  }
                                  checked={!value.hidden.includes(id)}
                                  disabled={!column.canHide}
                                  onCheckedChange={(checked) =>
                                    settings.update({
                                      ...value,
                                      hidden: checked
                                        ? value.hidden.filter((value) => value !== id)
                                        : [...value.hidden, id],
                                    })
                                  }
                                />
                                <span className="min-w-0 text-sm">
                                  <span id={labelId} className="block truncate" title={label(id)}>
                                    {label(id)}
                                  </span>
                                  {!column.canHide && (
                                    <span
                                      id={`${labelId}-description`}
                                      className="block text-xs text-muted-foreground"
                                    >
                                      {t("table.columns.alwaysVisible")}
                                    </span>
                                  )}
                                </span>
                              </label>
                              <DropdownMenu>
                                <DropdownMenuTrigger
                                  render={
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      aria-label={t("table.columns.menu", { column: label(id) })}
                                      className="size-8 shrink-0 p-0 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:size-11"
                                    />
                                  }
                                >
                                  <RiMoreLine aria-hidden="true" className="size-4" />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                  align="end"
                                  className="w-44 motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none"
                                >
                                  {settings.desktop && (
                                    <>
                                      <DropdownMenuItem
                                        className="min-h-9 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11"
                                        disabled={!column.canPin || section === "start"}
                                        onClick={() => pin(id, "start")}
                                      >
                                        {t("table.columns.pinStart")}
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        className="min-h-9 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11"
                                        disabled={!column.canPin || section === "center"}
                                        onClick={() => pin(id, false)}
                                      >
                                        {t("table.columns.unpin")}
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        className="min-h-9 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11"
                                        disabled={!column.canPin || section === "end"}
                                        onClick={() => pin(id, "end")}
                                      >
                                        {t("table.columns.pinEnd")}
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                    </>
                                  )}
                                  <DropdownMenuItem
                                    className="min-h-9 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11"
                                    disabled={index === 0}
                                    onClick={() => move(id, section, -1)}
                                  >
                                    {t("table.columns.moveUp")}
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    className="min-h-9 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11"
                                    disabled={index === sections[section].length - 1}
                                    onClick={() => move(id, section, 1)}
                                  >
                                    {t("table.columns.moveDown")}
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))}
                </div>
                <div aria-live="polite" aria-atomic="true" className="sr-only">
                  <span key={announcement.sequence}>{announcement.text}</span>
                </div>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
        <TooltipContent>{t("table.columns.title")}</TooltipContent>
      </Tooltip>
    </>
  );
}
