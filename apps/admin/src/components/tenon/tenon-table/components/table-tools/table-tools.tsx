import { RiRefreshLine, RiFullscreenLine, RiFullscreenExitLine } from "@remixicon/react";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import {
  TABLE_ICON_FEEDBACK_CLASSES,
  TABLE_TOOLBAR_ICON_CLASSES,
} from "../../constants/tenon-table.constants.ts";
import type { useTableSettings } from "../../hooks/use-table-settings.ts";
import type { getColumnLabels } from "../../utils/column-labels.util.ts";
import { TableSettings } from "../table-settings/table-settings.tsx";

type TableToolsProps = {
  tools?: { refresh?: boolean; settings?: boolean; fullscreen?: boolean };
  labels: ReturnType<typeof getColumnLabels>;
  settings: Pick<ReturnType<typeof useTableSettings>, "value" | "defaults" | "update">;
  isColumnPreferenceLocked: boolean;
  isPinCapped: boolean;
  // Cards apply neither density nor pins.
  isCardLayout: boolean;
  // A phone toolbar has Refresh and a Columns button that opens a sheet, without full screen.
  isPhone: boolean;
  isFetching: boolean;
  onRefresh: () => void;
  isFullscreen: boolean;
  onFullscreenChange: () => void;
  fullscreenRef: RefObject<HTMLButtonElement | null>;
};
const TOOL_BUTTON_CLASSES = `${TABLE_TOOLBAR_ICON_CLASSES} focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid`;
// The composite owns one ordered tool group; modules only choose which capabilities are visible.
export function TableTools({
  tools,
  labels,
  settings,
  isColumnPreferenceLocked,
  isPinCapped,
  isCardLayout,
  isPhone,
  isFetching,
  onRefresh,
  isFullscreen,
  onFullscreenChange,
  fullscreenRef,
}: TableToolsProps) {
  const { t } = useTranslation(["common"]);
  const fullscreenLabel = t(isFullscreen ? "table.tools.exitFullscreen" : "table.tools.fullscreen");
  const FullscreenIcon = isFullscreen ? RiFullscreenExitLine : RiFullscreenLine;
  const showSettings = tools?.settings !== false;
  const showFullscreen = Boolean(tools?.fullscreen) && !isPhone;
  if (tools?.refresh === false && !showSettings && !showFullscreen) {
    return null;
  }
  // Drawn 44px, the compact tools need no wider touch pitch.
  const buttonClasses = cn(TOOL_BUTTON_CLASSES, isPhone && "size-11");
  return (
    <fieldset
      aria-label={t("table.tools.title")}
      className={cn(
        "m-0 flex min-w-0 flex-wrap items-center gap-1 border-0 p-0",
        isPhone ? "ms-auto" : "pointer-coarse:gap-[calc(var(--spacing-tn-touch)-2rem)]",
      )}
    >
      {tools?.refresh !== false && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                className={buttonClasses}
                aria-label={t("table.tools.refresh")}
                disabled={isFetching}
                onClick={onRefresh}
              />
            }
          >
            <RiRefreshLine
              aria-hidden="true"
              className={cn(TABLE_ICON_FEEDBACK_CLASSES, isFetching && "motion-safe:animate-spin")}
            />
          </TooltipTrigger>
          <TooltipContent>{t("table.tools.refresh")}</TooltipContent>
        </Tooltip>
      )}
      {showFullscreen && (
        <Tooltip>
          <TooltipTrigger
            render={
              // Full screen focuses this button on entry and again on exit (useTableFullscreen).
              <Button
                ref={fullscreenRef}
                type="button"
                variant="ghost"
                className={TOOL_BUTTON_CLASSES}
                aria-label={fullscreenLabel}
                onClick={onFullscreenChange}
              />
            }
          >
            <FullscreenIcon aria-hidden="true" className={TABLE_ICON_FEEDBACK_CLASSES} />
          </TooltipTrigger>
          <TooltipContent>{fullscreenLabel}</TooltipContent>
        </Tooltip>
      )}
      {showSettings && (
        <TableSettings
          labels={labels}
          settings={settings}
          isCapped={isPinCapped}
          showPins={!isCardLayout && !isPhone}
          sheet={isPhone}
          disabled={isColumnPreferenceLocked}
          triggerClassName={buttonClasses}
        />
      )}
    </fieldset>
  );
}
