import {
  RiContractLeftLine,
  RiContractRightLine,
  RiDraggable,
  RiUnpinLine,
} from "@remixicon/react";
import { motion, useReducedMotion } from "motion/react";
import type { KeyboardEvent, PointerEvent } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import { TABLE_ICON_FEEDBACK_CLASSES } from "../../../../constants/tenon-table.constants.ts";
import type {
  ReconciledTableSettings,
  TableSettingsDefaults,
} from "../../../../utils/table-settings.util.ts";

type SettingsColumnRowProps = {
  column: TableSettingsDefaults["columns"][number];
  value: ReconciledTableSettings;
  section: "start" | "center" | "end";
  label: string;
  labelId: string;
  hintId: string;
  isDragging: boolean;
  isKeyboardDragging: boolean;
  onChange: (next: ReconciledTableSettings) => void;
  onPin: (id: string, side: "start" | "end" | false) => void;
  showPins: boolean;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
};
const ICON_CLASSES =
  "size-8 shrink-0 p-0 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid";
const PIN_CLASSES = `${ICON_CLASSES} forced-colors:aria-pressed:outline-2 forced-colors:aria-pressed:-outline-offset-2 forced-colors:aria-pressed:outline-[Highlight] forced-colors:aria-pressed:outline-solid`;

// A row keeps its labelled checkbox independent from its grip and its two side pin toggles.
export function SettingsColumnRow({
  column,
  value,
  section,
  label,
  labelId,
  hintId,
  isDragging,
  isKeyboardDragging,
  onChange,
  onPin,
  showPins,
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
  const StartPin = section === "start" ? RiUnpinLine : RiContractLeftLine;
  const EndPin = section === "end" ? RiUnpinLine : RiContractRightLine;
  return (
    <motion.li
      layout={isDragging ? false : "position"}
      transition={{
        layout: { duration: isReducedMotion ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] },
      }}
      data-column-id={id}
      className={cn(
        "group relative flex min-h-8.5 items-center gap-1 rounded-md px-1 hover:bg-muted/60 pointer-coarse:min-h-tn-touch pointer-coarse:gap-3 pointer-coarse:px-1.5",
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
      <label className="flex min-w-0 flex-1 items-center">
        <span className="flex size-8 shrink-0 items-center justify-center pointer-coarse:size-11">
          <Checkbox
            className="pointer-coarse:after:-inset-x-3.5"
            aria-labelledby={labelId}
            aria-describedby={column.canHide ? undefined : `${labelId}-description`}
            checked={!column.canHide || !value.hidden.includes(id)}
            disabled={!column.canHide}
            onCheckedChange={(checked) =>
              onChange({
                ...value,
                hidden: checked
                  ? value.hidden.filter((hidden) => hidden !== id)
                  : [...value.hidden, id],
              })
            }
          />
        </span>
        <span className="flex min-w-0 flex-1 flex-col px-1">
          <span id={labelId} className="block w-full truncate text-sm" title={label}>
            {label}
          </span>
          {!column.canHide && (
            <span id={`${labelId}-description`} className="text-xs text-muted-foreground">
              {t("table.columns.alwaysVisible")}
            </span>
          )}
        </span>
      </label>
      {showPins && (
        <div className="flex shrink-0 items-center opacity-0 group-hover:opacity-100 group-has-focus-visible:opacity-100 pointer-coarse:gap-[calc(var(--spacing-tn-touch)-2rem)] pointer-coarse:opacity-100">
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
              <StartPin aria-hidden="true" className={TABLE_ICON_FEEDBACK_CLASSES} />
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
              <EndPin aria-hidden="true" className={TABLE_ICON_FEEDBACK_CLASSES} />
            </TooltipTrigger>
            <TooltipContent>{endPinLabel}</TooltipContent>
          </Tooltip>
        </div>
      )}
    </motion.li>
  );
}
