import { RiRefreshLine, RiFullscreenLine, RiFullscreenExitLine } from "@remixicon/react";
import type { ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import {
  TABLE_ICON_FEEDBACK_CLASSES,
  TABLE_TOOLBAR_ICON_CLASSES,
} from "../../constants/tenon-table.constants.ts";

type TableToolsProps = {
  tools?: { refresh?: boolean; settings?: boolean; fullscreen?: boolean };
  settings: ReactNode;
  isFetching: boolean;
  onRefresh: () => void;
  fullscreen: boolean;
  onFullscreenChange: () => void;
  fullscreenRef: RefObject<HTMLButtonElement | null>;
};
const TOOL_BUTTON_CLASSES = `${TABLE_TOOLBAR_ICON_CLASSES} focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid`;
// The composite owns one ordered tool group; modules only choose which capabilities are visible.
export function TableTools({
  tools,
  settings,
  isFetching,
  onRefresh,
  fullscreen,
  onFullscreenChange,
  fullscreenRef,
}: TableToolsProps) {
  const { t } = useTranslation(["common"]);
  const fullscreenLabel = t(fullscreen ? "table.tools.exitFullscreen" : "table.tools.fullscreen");
  const FullscreenIcon = fullscreen ? RiFullscreenExitLine : RiFullscreenLine;
  if (tools?.refresh === false && tools.settings === false && !tools.fullscreen) {
    return null;
  }
  return (
    <fieldset
      aria-label={t("table.tools.title")}
      className="m-0 flex min-w-0 flex-wrap items-center gap-0 border-0 p-0 pointer-coarse:gap-[calc(var(--spacing-tn-touch)-2rem)]"
    >
      {tools?.refresh !== false && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                className={TOOL_BUTTON_CLASSES}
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
      {tools?.settings !== false && settings}
      {tools?.fullscreen && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                ref={fullscreenRef}
                type="button"
                variant="ghost"
                className={`${TOOL_BUTTON_CLASSES} forced-colors:aria-pressed:outline-2 forced-colors:aria-pressed:-outline-offset-2 forced-colors:aria-pressed:outline-[Highlight] forced-colors:aria-pressed:outline-solid`}
                aria-label={fullscreenLabel}
                aria-pressed={fullscreen}
                onClick={onFullscreenChange}
              />
            }
          >
            <FullscreenIcon
              aria-hidden="true"
              className={cn(TABLE_ICON_FEEDBACK_CLASSES, fullscreen && "text-primary")}
            />
          </TooltipTrigger>
          <TooltipContent>{fullscreenLabel}</TooltipContent>
        </Tooltip>
      )}
    </fieldset>
  );
}
