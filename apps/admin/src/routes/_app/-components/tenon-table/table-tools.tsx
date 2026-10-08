import {
  RiRefreshLine,
  RiExpandHeightLine,
  RiFullscreenLine,
  RiFullscreenExitLine,
} from "@remixicon/react";
import type { ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "#/components/ui/dropdown-menu.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { tableSettingsSchema } from "#/routes/_app/-schemas/table-settings.schema.ts";

import type { TenonTableSettings } from "./types/tenon-table.types.ts";

type TableToolsProps = {
  tools?: { refresh?: boolean; density?: boolean; columns?: boolean; fullscreen?: boolean };
  columns: ReactNode;
  isFetching: boolean;
  onRefresh: () => void;
  density: NonNullable<TenonTableSettings["density"]>;
  onDensityChange: (density: NonNullable<TenonTableSettings["density"]>) => void;
  fullscreen: boolean;
  onFullscreenChange: () => void;
  fullscreenRef: RefObject<HTMLButtonElement | null>;
};
const TOOL_BUTTON_CLASSES =
  "size-9 shrink-0 p-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid pointer-coarse:size-11";
const DENSITY_KEYS = {
  compact: { label: "table.density.compact", description: "table.density.compactDescription" },
  standard: { label: "table.density.standard", description: "table.density.standardDescription" },
  comfortable: {
    label: "table.density.comfortable",
    description: "table.density.comfortableDescription",
  },
} as const;

// The composite owns one ordered tool group; modules only choose which capabilities are visible.
export function TableTools({
  tools,
  columns,
  isFetching,
  onRefresh,
  density,
  onDensityChange,
  fullscreen,
  onFullscreenChange,
  fullscreenRef,
}: TableToolsProps) {
  const { t } = useTranslation(["common"]);
  const fullscreenLabel = t(fullscreen ? "table.tools.exitFullscreen" : "table.tools.fullscreen");
  const FullscreenIcon = fullscreen ? RiFullscreenExitLine : RiFullscreenLine;
  if (
    tools?.refresh === false &&
    tools.density === false &&
    tools.columns === false &&
    !tools.fullscreen
  ) {
    return null;
  }
  return (
    <fieldset
      aria-label={t("table.tools.title")}
      className="flex min-w-0 flex-wrap items-center gap-1 border-0 p-0"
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
              className={isFetching ? "motion-safe:animate-spin" : undefined}
            />
          </TooltipTrigger>
          <TooltipContent>{t("table.tools.refresh")}</TooltipContent>
        </Tooltip>
      )}
      {tools?.density !== false && (
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger
              render={
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      className={TOOL_BUTTON_CLASSES}
                      aria-label={t("table.tools.density")}
                    />
                  }
                />
              }
            >
              <RiExpandHeightLine aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent>{t("table.tools.density")}</TooltipContent>
          </Tooltip>
          <DropdownMenuContent className="max-h-[min(70dvh,560px)] w-[min(360px,calc(100vw-32px))] overflow-y-auto motion-reduce:transition-none data-open:motion-reduce:animate-none data-closed:motion-reduce:animate-none">
            <DropdownMenuRadioGroup
              value={density}
              onValueChange={(value) => {
                const parsed = tableSettingsSchema.shape.density.unwrap().safeParse(value);
                if (parsed.success) {
                  onDensityChange(parsed.data);
                }
              }}
            >
              {tableSettingsSchema.shape.density.unwrap().options.map((value) => (
                <DropdownMenuRadioItem
                  key={value}
                  value={value}
                  closeOnClick
                  className="pointer-coarse:min-h-11"
                >
                  <span className="flex flex-col">
                    <span>{t(DENSITY_KEYS[value].label)}</span>
                    <span className="text-xs text-muted-foreground">
                      {t(DENSITY_KEYS[value].description)}
                    </span>
                  </span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {tools?.columns !== false && columns}
      {tools?.fullscreen && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                ref={fullscreenRef}
                type="button"
                variant={fullscreen ? "secondary" : "ghost"}
                className={`${TOOL_BUTTON_CLASSES} aria-pressed:bg-(--brand-soft) aria-pressed:text-primary aria-pressed:hover:bg-(--brand-soft) aria-pressed:hover:text-primary forced-colors:aria-pressed:outline-2 forced-colors:aria-pressed:-outline-offset-2 forced-colors:aria-pressed:outline-[Highlight] forced-colors:aria-pressed:outline-solid`}
                aria-label={fullscreenLabel}
                aria-pressed={fullscreen}
                onClick={onFullscreenChange}
              />
            }
          >
            <FullscreenIcon aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent>{fullscreenLabel}</TooltipContent>
        </Tooltip>
      )}
    </fieldset>
  );
}
