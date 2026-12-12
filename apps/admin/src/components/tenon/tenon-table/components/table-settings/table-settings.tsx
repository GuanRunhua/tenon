import { RiCloseLine, RiLayoutColumnLine, RiRestartLine, RiSettings3Line } from "@remixicon/react";
import { use, useState } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";

import { LazyBoundary } from "#/components/feedback/lazy-boundary/lazy-boundary.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "#/components/ui/sheet.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { createLazyModuleLoader } from "#/lib/factories/lazy-module.factory.ts";
import { cn } from "#/lib/utils/class-names.util.ts";

import { TABLE_ICON_FEEDBACK_CLASSES } from "../../constants/tenon-table.constants.ts";
import type { useTableSettings } from "../../hooks/use-table-settings.ts";
import { tableSettingsSchema } from "../../schemas/table-settings.schema.ts";
import type { getColumnLabels } from "../../utils/column-labels.util.ts";
import {
  pinTableColumn,
  reconcileTableSettings,
  reorderTableColumns,
} from "../../utils/table-settings.util.ts";
import type { ReconciledTableSettings } from "../../utils/table-settings.util.ts";
import type { SettingsColumnList } from "./components/settings-column-list/settings-column-list.tsx";

const settingsColumnListLoader = createLazyModuleLoader(
  () => import("./components/settings-column-list/settings-column-list.tsx"),
);

function LazySettingsColumnList(props: ComponentProps<typeof SettingsColumnList>) {
  const { SettingsColumnList: ColumnList } = use(settingsColumnListLoader.load());
  return <ColumnList {...props} />;
}

type TableSettingsProps = {
  labels: ReturnType<typeof getColumnLabels>;
  settings: Pick<ReturnType<typeof useTableSettings>, "value" | "defaults" | "update">;
  isCapped: boolean;
  // The desktop table layout: pushpins in the list and a Density row heading the popover; cards
  // and the sheet show neither.
  showPins: boolean;
  // A phone opens the list in a bottom sheet from its Columns button instead of a popover at the gear.
  sheet: boolean;
  // The column lock closes the list and disables its button.
  disabled: boolean;
  triggerClassName: string;
};

// Every change writes at once; a closed or closing popover is inert and writes nothing.
export function TableSettings({
  labels,
  settings,
  isCapped,
  showPins,
  sheet,
  disabled,
  triggerClassName,
}: TableSettingsProps) {
  const { t } = useTranslation(["common"]);
  const [open, setOpen] = useState(false);
  const [openEpoch, setOpenEpoch] = useState(0);
  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setOpenEpoch((epoch) => epoch + 1);
    }
    setOpen(nextOpen);
  }
  // The primitive still owns the mounted exit of a list the lock retires.
  if (disabled && open) {
    setOpen(false);
  }
  const [announcement, setAnnouncement] = useState({ text: "", sequence: 0 });
  // Reset remounts the list, which puts down a picked-up row so Escape cannot restore its order.
  const [resets, setResets] = useState(0);
  const densities = tableSettingsSchema.shape.density
    .unwrap()
    .options.map((density) => ({ value: density, label: t(`table.density.${density}`) }));
  // Label renderers remain opaque, including native display columns.
  function label(id: string) {
    return labels.get(id)?.label ?? id;
  }
  // Repeated moves are individually announced without moving keyboard focus.
  function announce(text: string) {
    setAnnouncement((previous) => ({ text, sequence: previous.sequence + 1 }));
  }
  // A drag that outlives the lock keeps moving its pointer; its late writes stop here.
  function update(next: ReconciledTableSettings) {
    if (open) {
      settings.update(next);
    }
  }
  // Pin actions affect saved choices; temporary viewport caps belong to the native grid.
  function pin(id: string, side: "start" | "end" | false) {
    update(pinTableColumn(settings.value, id, side));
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
  function reset() {
    update({ ...reconcileTableSettings(settings.defaults, null), density: settings.value.density });
    setResets((count) => count + 1);
  }
  const list =
    openEpoch > 0 ? (
      <LazyBoundary
        fallback={<div data-table-settings-loading="" className="min-h-24" />}
        resetKey={openEpoch}
        onRetry={settingsColumnListLoader.reset}
      >
        <LazySettingsColumnList
          key={resets}
          value={settings.value}
          defaults={settings.defaults}
          label={label}
          onChange={update}
          onReorder={(section, ids) => update(reorderTableColumns(settings.value, section, ids))}
          onPin={pin}
          showPins={showPins}
          announce={announce}
        />
      </LazyBoundary>
    ) : null;
  const triggerLabel = t(sheet ? "table.columns.title" : "table.tools.tableSettings");
  const TriggerIcon = sheet ? RiLayoutColumnLine : RiSettings3Line;
  const button = (
    <Button
      type="button"
      variant="ghost"
      className={cn(
        triggerClassName,
        "aria-expanded:bg-transparent aria-expanded:hover:bg-muted dark:aria-expanded:hover:bg-muted/50",
      )}
      aria-label={triggerLabel}
      disabled={disabled}
    />
  );
  const trigger = (
    <Tooltip>
      <TooltipTrigger
        render={sheet ? <SheetTrigger render={button} /> : <PopoverTrigger render={button} />}
      >
        <TriggerIcon
          aria-hidden="true"
          className={cn(TABLE_ICON_FEEDBACK_CLASSES, "group-aria-expanded/button:text-primary")}
        />
      </TooltipTrigger>
      <TooltipContent>{triggerLabel}</TooltipContent>
    </Tooltip>
  );
  const liveRegion = (
    <div aria-live="polite" aria-atomic="true" className="sr-only">
      <span key={announcement.sequence}>{announcement.text}</span>
    </div>
  );
  if (sheet) {
    return (
      <Sheet open={open} onOpenChange={handleOpenChange}>
        {trigger}
        <SheetContent
          side="bottom"
          showCloseButton={false}
          inert={!open}
          className="max-h-[85dvh] gap-3 rounded-t-(--tn-float-radius) p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <SheetTitle className="font-semibold">{t("table.columns.title")}</SheetTitle>
            <SheetClose
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="-me-3 size-11"
                  aria-label={t("actions.close")}
                />
              }
            >
              <RiCloseLine aria-hidden="true" />
            </SheetClose>
          </div>
          {list}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-11" onClick={reset}>
              {t("table.columns.reset")}
            </Button>
            <SheetClose render={<Button type="button" className="h-11" />}>
              {t("actions.done")}
            </SheetClose>
          </div>
          {liveRegion}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      {trigger}
      <PopoverContent
        align="end"
        inert={!open}
        aria-label={t("table.tools.tableSettings")}
        className="max-h-(--available-height) w-75 gap-1 p-1.5"
      >
        {showPins && (
          <div className="flex items-center justify-between gap-2 pl-2">
            <span>{t("table.tools.density")}</span>
            <Select
              items={densities}
              value={settings.value.density}
              onValueChange={(density) => {
                if (density) {
                  update({ ...settings.value, density });
                }
              }}
            >
              <SelectTrigger
                type="button"
                className="min-w-32"
                aria-label={t("table.tools.density")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {densities.map((density) => (
                  <SelectItem key={density.value} value={density.value}>
                    {density.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {/* A heading rather than the popover's title, which would replace its Table settings name. */}
        <div className="flex items-center justify-between gap-2 pl-2">
          <h2 className="font-semibold">{t("table.columns.title")}</h2>
          <Button type="button" variant="ghost" size="sm" onClick={reset}>
            <RiRestartLine aria-hidden="true" />
            {t("table.columns.reset")}
          </Button>
        </div>
        {list}
        {showPins && isCapped && (
          <p className="px-2 text-xs text-muted-foreground">{t("table.columns.capNote")}</p>
        )}
        {liveRegion}
      </PopoverContent>
    </Popover>
  );
}
