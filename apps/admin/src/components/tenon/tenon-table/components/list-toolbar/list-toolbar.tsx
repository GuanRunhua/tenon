import { RiFilter3Line } from "@remixicon/react";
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
  isAdvancedFilterOpen: boolean;
  conditionCount: number;
  onAdvancedFilterToggle: () => void;
  filterPanelId: string;
  showSearch?: boolean;
  showAdvanced?: boolean;
  searchState?: { syncToUrl: boolean; search: object };
  extra?: ReactNode;
  chips?: ReactNode;
  sort?: ReactNode;
  tools?: ReactNode;
  isPhone?: boolean;
};
// Module content and applied-filter chips lead; Search, Filters, Sort and the tools end the row.
// A phone stacks a full-width search, a row of Filters, Sort and the tools, and a scrolling chip row.
export function ListToolbar({
  keyword,
  onKeywordChange,
  onKeywordDraftChange,
  placeholder,
  isAdvancedFilterOpen,
  conditionCount,
  onAdvancedFilterToggle,
  filterPanelId,
  showSearch = true,
  showAdvanced = true,
  searchState,
  extra,
  chips,
  sort,
  tools,
  isPhone = false,
}: ListToolbarProps) {
  const { t } = useTranslation(["common"]);
  const advancedLabel = conditionCount
    ? `${t("lists.advanced")}, ${t("lists.conditions", { count: conditionCount })}`
    : t("lists.advanced");
  const count = conditionCount > 0 && (
    <span
      aria-hidden="true"
      className={cn(
        "h-4 min-w-4 rounded-full bg-primary px-1 text-center text-xs text-primary-foreground tabular-nums",
        !isPhone && "absolute top-0 right-0",
      )}
    >
      {conditionCount}
    </span>
  );
  const search = showSearch && (
    <KeywordSearch
      value={keyword}
      onChange={onKeywordChange}
      onDraftChange={onKeywordDraftChange}
      placeholder={placeholder}
      state={searchState}
      isPhone={isPhone}
    />
  );
  if (isPhone) {
    return (
      <div data-slot="table-toolbar" className="flex shrink-0 flex-col gap-2 px-4 py-2">
        {search}
        <div className="flex items-center gap-2 empty:hidden">
          {showAdvanced && (
            <Button
              type="button"
              variant="outline"
              className="h-11"
              aria-label={advancedLabel}
              aria-expanded={isAdvancedFilterOpen}
              aria-controls={filterPanelId}
              onClick={onAdvancedFilterToggle}
            >
              <RiFilter3Line aria-hidden="true" />
              {t("lists.advanced")}
              {count}
            </Button>
          )}
          {sort}
          {tools}
        </div>
        {/* The padding keeps the chips' coarse touch targets inside the scrolling row. */}
        <div className="-my-2 flex scrollbar-none items-center gap-2 overflow-x-auto py-2 *:shrink-0 empty:hidden supports-[animation-timeline:scroll()]:scroll-fade-x supports-[animation-timeline:scroll()]:scroll-px-10 pointer-coarse:gap-[calc(var(--spacing-tn-touch)-1.75rem)]">
          {extra}
          {chips}
        </div>
      </div>
    );
  }
  return (
    <div data-slot="table-toolbar" className="flex shrink-0 flex-wrap items-center gap-3 px-4 py-2">
      {/* Coarse 28px chips sit 44px apart, so their buttons' touch targets never overlap. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 empty:hidden pointer-coarse:gap-[calc(var(--spacing-tn-touch)-1.75rem)]">
        {extra}
        {chips}
      </div>
      <div className="ml-auto flex max-w-full min-w-0 flex-wrap items-center justify-end gap-1 empty:hidden pointer-coarse:gap-[calc(var(--spacing-tn-touch)-2rem)]">
        {search}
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
                    isAdvancedFilterOpen &&
                      "forced-colors:outline-2 forced-colors:-outline-offset-2 forced-colors:outline-[Highlight] forced-colors:outline-solid",
                  )}
                  aria-label={advancedLabel}
                  aria-expanded={isAdvancedFilterOpen}
                  aria-controls={filterPanelId}
                  onClick={onAdvancedFilterToggle}
                />
              }
            >
              <RiFilter3Line
                aria-hidden="true"
                className={cn(TABLE_ICON_FEEDBACK_CLASSES, isAdvancedFilterOpen && "text-primary")}
              />
              {count}
            </TooltipTrigger>
            <TooltipContent>{advancedLabel}</TooltipContent>
          </Tooltip>
        )}
        {sort}
        {tools}
      </div>
    </div>
  );
}
