import { RiSearchLine, RiGroupLine } from "@remixicon/react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";

import type { TableIcon } from "../../types/tenon-table.types.ts";
type ListEmptyProps = {
  hasFilters: boolean;
  emptyTitle: string;
  icon?: TableIcon;
  onClear: () => void;
};
// A filtered empty result offers recovery without removing independent display preferences.
export function ListEmpty({ hasFilters, emptyTitle, icon = RiGroupLine, onClear }: ListEmptyProps) {
  const { t } = useTranslation(["common"]);
  const Icon = hasFilters ? RiSearchLine : icon;
  return (
    <Empty className="min-h-60">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>{hasFilters ? t("lists.noResults") : emptyTitle}</EmptyTitle>
        <EmptyDescription>
          {t(hasFilters ? "lists.noResultsDescription" : "lists.noDataDescription")}
        </EmptyDescription>
      </EmptyHeader>
      {hasFilters && (
        <EmptyContent>
          <Button type="button" variant="outline" onClick={onClear}>
            {t("lists.clearFilters")}
          </Button>
        </EmptyContent>
      )}
    </Empty>
  );
}
