import { useId } from "react";
import { useTranslation } from "react-i18next";

import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Input } from "#/components/ui/input.tsx";

import type {
  ReconciledTableSettings,
  TableSettingsDefaults,
} from "../../../../utils/table-settings.util.ts";

type ColumnDetailsProps = {
  column: TableSettingsDefaults["columns"][number];
  label: string;
  draft: ReconciledTableSettings;
  onChange: (next: ReconciledTableSettings) => void;
};

// Base pixels and growth are separate preferences; rendered surplus never enters these inputs.
export function ColumnDetails({ column, label, draft, onChange }: ColumnDetailsProps) {
  const { t } = useTranslation(["common"]);
  const fieldId = useId();
  const width = draft.sizes[column.id] ?? column.size;
  const growth = draft.grow[column.id] ?? column.grow;
  const isPinned = draft.pinning.start.includes(column.id) || draft.pinning.end.includes(column.id);
  const isFixed = column.minSize === column.maxSize;
  const isAutomatic =
    (growth > 0 || !Number.isFinite(growth)) && !draft.resized.includes(column.id);
  const hasInvalidWidth =
    !Number.isFinite(width) || width < column.minSize || width > column.maxSize;
  const hasInvalidGrowth = !Number.isFinite(growth) || growth < 0;
  const automaticWeight = growth > 0 ? growth : column.grow || 1;
  let growthDescription = t("table.settings.growthDescription");
  if (isPinned) {
    growthDescription = t("table.settings.pinnedGrowth");
  } else if (isFixed) {
    growthDescription = t("table.settings.fixedGrowth");
  } else if (draft.resized.includes(column.id)) {
    growthDescription = t("table.settings.manualWidth");
  }
  return (
    <aside
      aria-label={t("table.settings.details", { column: label })}
      className="min-w-0 space-y-6 border-t bg-muted/20 px-5 py-5 sm:border-t-0 sm:border-l sm:px-6"
    >
      <h3 id={`${fieldId}-name`} className="text-sm font-semibold">
        {label}
      </h3>
      <div className="space-y-2">
        <label htmlFor={`${fieldId}-width`} className="block text-sm font-medium">
          {t("table.settings.baseWidth")}
        </label>
        <div className="flex items-center gap-2">
          <Input
            id={`${fieldId}-width`}
            type="number"
            step="any"
            min={column.minSize}
            max={column.maxSize}
            disabled={!column.canResize || isFixed}
            value={Number.isFinite(width) ? width : ""}
            aria-label={t("table.settings.widthLabel", { column: label })}
            aria-invalid={hasInvalidWidth}
            aria-describedby={`${fieldId}-width-note`}
            className="h-10 w-28 tabular-nums pointer-coarse:h-11"
            onChange={(event) =>
              onChange({
                ...draft,
                sizes: {
                  ...draft.sizes,
                  [column.id]: event.target.value === "" ? NaN : Number(event.target.value),
                },
                resized: [...new Set([...draft.resized, column.id])],
              })
            }
          />
          <span className="text-sm text-muted-foreground">{t("table.settings.pixels")}</span>
        </div>
        <p
          id={`${fieldId}-width-note`}
          className={`text-sm ${hasInvalidWidth ? "text-destructive" : "text-muted-foreground"}`}
        >
          {t(
            !column.canResize || isFixed
              ? "table.settings.fixedWidth"
              : "table.settings.widthBounds",
            { min: column.minSize, max: column.maxSize, width },
          )}
        </p>
      </div>
      <div className="space-y-3 border-t pt-5">
        <label className="flex min-h-10 items-center gap-2 pointer-coarse:min-h-11">
          <Checkbox
            aria-labelledby={`${fieldId}-name ${fieldId}-grow`}
            checked={isAutomatic}
            disabled={isPinned || isFixed}
            onCheckedChange={(checked) =>
              onChange({
                ...draft,
                grow: {
                  ...draft.grow,
                  [column.id]: checked ? automaticWeight : 0,
                },
                resized: checked ? draft.resized.filter((id) => id !== column.id) : draft.resized,
              })
            }
          />
          <span id={`${fieldId}-grow`} className="text-sm font-medium">
            {t("table.settings.autoFill")}
          </span>
        </label>
        <p className="text-sm text-muted-foreground">{growthDescription}</p>
        <label htmlFor={`${fieldId}-weight`} className="block text-sm font-medium">
          {t("table.settings.growthWeight")}
        </label>
        <Input
          id={`${fieldId}-weight`}
          type="number"
          min="0"
          step="any"
          disabled={!isAutomatic || isPinned || isFixed}
          value={Number.isFinite(growth) ? growth : ""}
          aria-label={t("table.settings.weightLabel", { column: label })}
          aria-invalid={hasInvalidGrowth}
          className="h-10 w-28 tabular-nums pointer-coarse:h-11"
          onChange={(event) =>
            onChange({
              ...draft,
              grow: {
                ...draft.grow,
                [column.id]:
                  event.target.value === "" || Number(event.target.value) <= 0
                    ? NaN
                    : Number(event.target.value),
              },
            })
          }
        />
        <p className={`text-sm ${hasInvalidGrowth ? "text-destructive" : "text-muted-foreground"}`}>
          {t(
            hasInvalidGrowth ? "table.settings.invalidWeight" : "table.settings.weightDescription",
          )}
        </p>
      </div>
    </aside>
  );
}
