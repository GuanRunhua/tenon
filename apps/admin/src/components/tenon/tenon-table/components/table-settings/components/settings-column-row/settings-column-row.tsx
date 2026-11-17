import { RiDraggable, RiMoreLine, RiSideBarLine, RiSidebarUnfoldLine } from "@remixicon/react";
import { motion, useReducedMotion } from "motion/react";
import type { KeyboardEvent, PointerEvent, RefObject } from "react";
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

import { TABLE_ICON_FEEDBACK_CLASSES } from "../../../../constants/tenon-table.constants.ts";
import type {
  ReconciledTableSettings,
  TableSettingsDefaults,
} from "../../../../utils/table-settings.util.ts";

type SettingsColumnRowProps = {
  listRef: RefObject<HTMLDivElement | null>;
  column: TableSettingsDefaults["columns"][number];
  draft: ReconciledTableSettings;
  section: "start" | "center" | "end";
  index: number;
  count: number;
  selected?: string;
  label: string;
  labelId: string;
  hintId: string;
  isDragging: boolean;
  isKeyboardDragging: boolean;
  onSelect: (id: string) => void;
  onChange: (next: ReconciledTableSettings) => void;
  onPin: (id: string, side: "start" | "end" | false) => void;
  onMove: (direction: -1 | 1) => void;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
};
const ICON_CLASSES =
  "size-8 shrink-0 p-0 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid";
const PIN_CLASSES = `${ICON_CLASSES} forced-colors:aria-pressed:outline-2 forced-colors:aria-pressed:-outline-offset-2 forced-colors:aria-pressed:outline-[Highlight] forced-colors:aria-pressed:outline-solid`;

// A row keeps its checkbox independent from selection, grip and native accessible move/pin menu.
export function SettingsColumnRow({
  listRef,
  column,
  draft,
  section,
  index,
  count,
  selected,
  label,
  labelId,
  hintId,
  isDragging,
  isKeyboardDragging,
  onSelect,
  onChange,
  onPin,
  onMove,
  onPointerDown,
  onKeyDown,
}: SettingsColumnRowProps) {
  const { t } = useTranslation(["common"]);
  const isReducedMotion = useReducedMotion();
  const id = column.id;
  const startPinLabel = t(
    section === "start" ? "table.settings.unpinLabel" : "table.settings.pinStartLabel",
    { column: label },
  );
  const endPinLabel = t(
    section === "end" ? "table.settings.unpinLabel" : "table.settings.pinEndLabel",
    { column: label },
  );
  return (
    <motion.li
      layout={isDragging ? false : "position"}
      transition={{
        layout: { duration: isReducedMotion ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] },
      }}
      data-column-id={id}
      className={cn(
        "group relative flex min-h-11 items-center gap-1 rounded-lg px-1 pointer-coarse:min-h-tn-touch pointer-coarse:gap-3 pointer-coarse:px-1.5",
        selected === id
          ? // The edge shows only for an achromatic brand, whose fill differs from hover by lightness.
            "bg-tn-brand-selected inset-ring inset-ring-tn-brand-selected-edge hover:bg-tn-brand-selected forced-colors:outline-2 forced-colors:-outline-offset-2 forced-colors:outline-[Highlight] forced-colors:outline-solid"
          : "hover:bg-muted/60",
        isDragging && "opacity-0",
        isKeyboardDragging && "outline-2 outline-ring",
      )}
    >
      <Button
        data-settings-grip=""
        type="button"
        variant="ghost"
        aria-label={t("table.settings.reorder", { column: label })}
        aria-describedby={hintId}
        aria-pressed={isKeyboardDragging}
        className={`${ICON_CLASSES} cursor-grab touch-none active:cursor-grabbing`}
        onPointerDown={(event) => onPointerDown(event)}
        onKeyDown={(event) => onKeyDown(event)}
      >
        <RiDraggable aria-hidden="true" className={TABLE_ICON_FEEDBACK_CLASSES} />
      </Button>
      <span className="flex size-8 shrink-0 items-center justify-center pointer-coarse:size-11">
        <Checkbox
          className="pointer-coarse:after:-inset-x-3.5"
          aria-labelledby={labelId}
          aria-describedby={column.canHide ? undefined : `${labelId}-description`}
          checked={!column.canHide || !draft.hidden.includes(id)}
          disabled={!column.canHide}
          onCheckedChange={(checked) =>
            onChange({
              ...draft,
              hidden: checked
                ? draft.hidden.filter((value) => value !== id)
                : [...draft.hidden, id],
            })
          }
        />
      </span>
      <button
        type="button"
        aria-label={label}
        aria-pressed={selected === id}
        onClick={() => onSelect(id)}
        className="flex min-h-10 min-w-0 flex-1 flex-col justify-center rounded-md px-2 text-left outline-none focus-visible:outline-2 focus-visible:outline-ring aria-pressed:text-primary pointer-coarse:min-h-11"
      >
        <span id={labelId} className="block w-full truncate text-sm" title={label}>
          {label}
        </span>
        {!column.canHide && (
          <span id={`${labelId}-description`} className="text-xs text-muted-foreground">
            {t("table.columns.alwaysVisible")}
          </span>
        )}
      </button>
      <div className="flex shrink-0 items-center opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:gap-[calc(var(--spacing-tn-touch)-2rem)] pointer-coarse:opacity-100">
        <Tooltip disabled={!column.canPin}>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                aria-label={startPinLabel}
                aria-pressed={section === "start"}
                disabled={!column.canPin}
                className={PIN_CLASSES}
                onClick={() => onPin(id, section === "start" ? false : "start")}
              />
            }
          >
            <RiSideBarLine
              aria-hidden="true"
              className={cn(TABLE_ICON_FEEDBACK_CLASSES, section === "start" && "text-primary")}
            />
          </TooltipTrigger>
          <TooltipContent>{startPinLabel}</TooltipContent>
        </Tooltip>
        <Tooltip disabled={!column.canPin}>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                aria-label={endPinLabel}
                aria-pressed={section === "end"}
                disabled={!column.canPin}
                className={PIN_CLASSES}
                onClick={() => onPin(id, section === "end" ? false : "end")}
              />
            }
          >
            <RiSidebarUnfoldLine
              aria-hidden="true"
              className={cn(TABLE_ICON_FEEDBACK_CLASSES, section === "end" && "text-primary")}
            />
          </TooltipTrigger>
          <TooltipContent>{endPinLabel}</TooltipContent>
        </Tooltip>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              aria-label={t("table.columns.menu", { column: label })}
              data-settings-menu=""
              className={ICON_CLASSES}
            />
          }
        >
          <RiMoreLine aria-hidden="true" className={TABLE_ICON_FEEDBACK_CLASSES} />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          finalFocus={() => {
            const row = [
              ...(listRef.current?.querySelectorAll<HTMLElement>("li[data-column-id]") ?? []),
            ].find((element) => element.dataset.columnId === id);
            return row?.querySelector<HTMLElement>("[data-settings-menu]");
          }}
        >
          <DropdownMenuItem
            className="pointer-coarse:min-h-11"
            disabled={!column.canPin || section === "start"}
            onClick={() => onPin(id, "start")}
          >
            {t("table.columns.pinStart")}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="pointer-coarse:min-h-11"
            disabled={!column.canPin || section === "center"}
            onClick={() => onPin(id, false)}
          >
            {t("table.columns.unpin")}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="pointer-coarse:min-h-11"
            disabled={!column.canPin || section === "end"}
            onClick={() => onPin(id, "end")}
          >
            {t("table.columns.pinEnd")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="pointer-coarse:min-h-11"
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            {t("table.columns.moveUp")}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="pointer-coarse:min-h-11"
            disabled={index === count - 1}
            onClick={() => onMove(1)}
          >
            {t("table.columns.moveDown")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </motion.li>
  );
}
