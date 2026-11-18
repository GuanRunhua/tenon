import { RiCloseLine } from "@remixicon/react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import type { FilterTree, SearchConfig } from "@tenon/contracts";

import type { NormalFilterValue } from "../../types/list-search.types.ts";
import type { FilterValue } from "../../types/tenon-table.types.ts";
import { countFilterRules } from "../../utils/filter-tree.util.ts";
import { readNormalFilterValue } from "../../utils/normal-filter.util.ts";

type FilterChipsProps = {
  config: SearchConfig;
  values: object;
  filter: FilterTree | undefined;
  labelField: (name: string) => string;
  labelValue: (name: string, value: FilterValue) => string;
  disabled: boolean;
  onRemove: (name: string) => void;
  onClearConditions: () => void;
  onClearAll: () => void;
};

// Array.isArray leaves a readonly array in the union's other branch.
function isValueList(value: NormalFilterValue): value is readonly string[] {
  return Array.isArray(value);
}

// Applied filters in definition order, each removable on its own; a builder query is one chip.
export function FilterChips({
  config,
  values,
  filter,
  labelField,
  labelValue,
  disabled,
  onRemove,
  onClearConditions,
  onClearAll,
}: FilterChipsProps) {
  const { t } = useTranslation(["common"]);
  function describe(name: string, value: NormalFilterValue) {
    if (isValueList(value)) {
      const labels = value.map((item) => labelValue(name, item));
      return labels.length > 2 ? `${labels[0]} +${labels.length - 1}` : labels.join(", ");
    }
    if (typeof value === "object") {
      return `${value.from ?? t("lists.from")} – ${value.to ?? t("lists.to")}`;
    }
    return labelValue(name, value);
  }
  const chips = [
    ...(filter
      ? [
          {
            key: "",
            text: t("lists.conditionsChip", { count: countFilterRules(filter) }),
            remove: onClearConditions,
          },
        ]
      : []),
    ...Object.keys(config.filters).flatMap((name) => {
      const value = readNormalFilterValue(values, name);
      if (value === undefined) {
        return [];
      }
      const text = t("lists.filterChip", { field: labelField(name), value: describe(name, value) });
      return [{ key: name, text, remove: () => onRemove(name) }];
    }),
  ];
  return (
    <>
      {chips.map((chip) => (
        <span
          key={chip.key}
          className="inline-flex h-7 max-w-full min-w-0 items-center gap-1 rounded-full border bg-background ps-2.5 pe-0.5 text-sm font-medium"
        >
          <span className="truncate">{chip.text}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="rounded-full text-muted-foreground"
            aria-label={t("lists.removeFilter", { filter: chip.text })}
            disabled={disabled}
            onClick={chip.remove}
          >
            <RiCloseLine aria-hidden="true" />
          </Button>
        </span>
      ))}
      {chips.length > 1 && (
        <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={onClearAll}>
          {t("lists.clearAll")}
        </Button>
      )}
    </>
  );
}
