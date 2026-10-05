import { RiFilter3Line } from "@remixicon/react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { KeywordSearch } from "#/routes/_app/-components/keyword-search/keyword-search.tsx";
type ListToolbarProps = {
  keyword: string;
  onKeywordChange: (value: string) => void;
  placeholder?: string;
  quickFilters?: ReactNode;
  isExpanded: boolean;
  conditionCount: number;
  onToggle: () => void;
  filterPanelId: string;
};
// Keep the frequently used search and quick choices alongside the explicit advanced-filter action.
export function ListToolbar({
  keyword,
  onKeywordChange,
  placeholder,
  quickFilters,
  isExpanded,
  conditionCount,
  onToggle,
  filterPanelId,
}: ListToolbarProps) {
  const { t } = useTranslation(["common"]);
  return (
    <div className="flex flex-wrap items-center gap-3 p-4">
      <KeywordSearch value={keyword} onChange={onKeywordChange} placeholder={placeholder} />
      {quickFilters}
      <Button
        type="button"
        variant={isExpanded ? "secondary" : "outline"}
        className="h-10 gap-2 pointer-coarse:h-11"
        aria-expanded={isExpanded}
        aria-controls={filterPanelId}
        onClick={onToggle}
      >
        <RiFilter3Line aria-hidden="true" />
        {t("lists.advanced")}
        {conditionCount > 0 && (
          <span className="rounded bg-muted px-1.5 text-xs tabular-nums">{conditionCount}</span>
        )}
      </Button>
    </div>
  );
}
