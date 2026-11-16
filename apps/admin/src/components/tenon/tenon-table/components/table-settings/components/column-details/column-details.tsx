import { useId } from "react";
import { useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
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

// The base width preference; leftover table width never enters this input.
export function ColumnDetails({ column, label, draft, onChange }: ColumnDetailsProps) {
  const { t } = useTranslation(["common"]);
  const fieldId = useId();
  const width = draft.sizes[column.id] ?? column.size;
  const isFixed = column.minSize === column.maxSize;
  const hasInvalidWidth =
    !Number.isFinite(width) || width < column.minSize || width > column.maxSize;
  return (
    <aside
      aria-label={t("table.settings.details", { column: label })}
      className="min-w-0 space-y-6 border-t bg-muted/20 px-5 py-5 sm:border-t-0 sm:border-l sm:px-6"
    >
      <h3 className="text-sm font-semibold">{label}</h3>
      <FormField
        label={t("table.settings.baseWidth")}
        accessibleLabel={t("table.settings.widthLabel", { column: label })}
        required
        invalid={hasInvalidWidth}
      >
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
            className="w-28 tabular-nums"
            onChange={(event) =>
              onChange({
                ...draft,
                sizes: {
                  ...draft.sizes,
                  [column.id]: event.target.value === "" ? NaN : Number(event.target.value),
                },
              })
            }
          />
          <span className="text-sm text-muted-foreground">{t("table.settings.pixels")}</span>
        </div>
        <p
          id={`${fieldId}-width-note`}
          className={`text-sm ${hasInvalidWidth ? "text-tn-error-fg" : "text-muted-foreground"}`}
        >
          {t(
            !column.canResize || isFixed
              ? "table.settings.fixedWidth"
              : "table.settings.widthBounds",
            { min: column.minSize, max: column.maxSize, width },
          )}
        </p>
      </FormField>
    </aside>
  );
}
