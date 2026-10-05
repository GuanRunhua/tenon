import { RiSearchLine, RiGroupLine } from "@remixicon/react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
type ListEmptyProps = { hasFilters: boolean; emptyTitle: string; onClear: () => void };
// A filtered empty result offers recovery without removing independent display preferences.
export function ListEmpty({ hasFilters, emptyTitle, onClear }: ListEmptyProps) {
  const { t } = useTranslation(["common"]);
  const Icon = hasFilters ? RiSearchLine : RiGroupLine;
  return (
    <div className="flex min-h-60 flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <Icon className="size-8 text-muted-foreground" aria-hidden="true" />
      <p className="font-medium">{hasFilters ? t("lists.noResults") : emptyTitle}</p>
      <p className="text-sm text-muted-foreground">
        {t(hasFilters ? "lists.noResultsDescription" : "lists.noDataDescription")}
      </p>
      {hasFilters && (
        <Button
          type="button"
          variant="outline"
          className="h-10 pointer-coarse:h-11"
          onClick={onClear}
        >
          {t("lists.clearFilters")}
        </Button>
      )}
    </div>
  );
}
