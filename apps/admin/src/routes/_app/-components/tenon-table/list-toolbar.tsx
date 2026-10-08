import { RiFilter3Line } from "@remixicon/react";
import { Children } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import { KeywordSearch } from "./keyword-search.tsx";
type ListToolbarProps = {
  keyword: string;
  onKeywordChange: (value: string) => void;
  placeholder?: string;
  quickFilters?: ReactNode;
  isExpanded: boolean;
  conditionCount: number;
  onToggle: () => void;
  filterPanelId: string;
  showSearch?: boolean;
  showAdvanced?: boolean;
  searchState?: { syncToUrl: boolean; search: object };
  extra?: ReactNode;
  tools?: ReactNode;
};
// Unmatched quick filters stay at the start; search discloses beside the right-hand actions.
export function ListToolbar({
  keyword,
  onKeywordChange,
  placeholder,
  quickFilters,
  isExpanded,
  conditionCount,
  onToggle,
  filterPanelId,
  showSearch = true,
  showAdvanced = true,
  searchState,
  extra,
  tools,
}: ListToolbarProps) {
  const { t } = useTranslation(["common"]);
  const advancedLabel = conditionCount
    ? `${t("lists.advanced")}, ${t("lists.conditions", { count: conditionCount })}`
    : t("lists.advanced");
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-3 p-4">
      {Children.count(quickFilters) > 0 && (
        <div className="flex min-w-0 flex-wrap items-center gap-3">{quickFilters}</div>
      )}
      <div className="ml-auto flex max-w-full min-w-0 flex-wrap items-center justify-end">
        {extra}
        {showSearch && (
          <KeywordSearch
            value={keyword}
            onChange={onKeywordChange}
            placeholder={placeholder}
            state={searchState}
          />
        )}
        {showAdvanced && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant={isExpanded ? "secondary" : "ghost"}
                  className={cn(
                    "relative size-10 shrink-0 p-0 pointer-coarse:size-11",
                    isExpanded &&
                      "aria-expanded:bg-(--brand-soft) aria-expanded:text-primary aria-expanded:hover:bg-(--brand-soft) aria-expanded:hover:text-primary forced-colors:outline-2 forced-colors:-outline-offset-2 forced-colors:outline-[Highlight] forced-colors:outline-solid",
                  )}
                  aria-label={advancedLabel}
                  aria-expanded={isExpanded}
                  aria-controls={filterPanelId}
                  onClick={onToggle}
                />
              }
            >
              <RiFilter3Line aria-hidden="true" />
              {conditionCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 min-w-4 rounded bg-muted px-1 text-xs tabular-nums"
                >
                  {conditionCount}
                </span>
              )}
            </TooltipTrigger>
            <TooltipContent>{advancedLabel}</TooltipContent>
          </Tooltip>
        )}
        {tools}
      </div>
    </div>
  );
}
