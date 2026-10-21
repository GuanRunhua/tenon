import { RiFilter3Line } from "@remixicon/react";
import { Children } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import {
  TABLE_ICON_FEEDBACK_CLASSES,
  TABLE_TOOLBAR_ICON_CLASSES,
} from "../../constants/tenon-table.constants.ts";
import { KeywordSearch } from "../keyword-search/keyword-search.tsx";
type ListToolbarProps = {
  keyword: string;
  onKeywordChange: (value: string) => void;
  onKeywordDraftChange?: () => void;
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
  onKeywordDraftChange,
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
    <div data-slot="table-toolbar" className="flex shrink-0 flex-wrap items-center gap-3 px-4 py-2">
      {Children.count(quickFilters) > 0 && (
        <div className="flex min-w-0 flex-wrap items-center gap-3">{quickFilters}</div>
      )}
      <div className="ml-auto flex max-w-full min-w-0 flex-wrap items-center justify-end gap-2">
        {extra}
        <div className="flex max-w-full min-w-0 flex-wrap items-center justify-end empty:hidden">
          {showSearch && (
            <KeywordSearch
              value={keyword}
              onChange={onKeywordChange}
              onDraftChange={onKeywordDraftChange}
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
                    variant="ghost"
                    className={cn(
                      TABLE_TOOLBAR_ICON_CLASSES,
                      "relative aria-expanded:bg-transparent aria-expanded:hover:bg-muted dark:aria-expanded:hover:bg-muted/50",
                      isExpanded &&
                        "forced-colors:outline-2 forced-colors:-outline-offset-2 forced-colors:outline-[Highlight] forced-colors:outline-solid",
                    )}
                    aria-label={advancedLabel}
                    aria-expanded={isExpanded}
                    aria-controls={filterPanelId}
                    onClick={onToggle}
                  />
                }
              >
                <RiFilter3Line
                  aria-hidden="true"
                  className={cn(TABLE_ICON_FEEDBACK_CLASSES, isExpanded && "text-primary")}
                />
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
    </div>
  );
}
