import { useTranslation } from "react-i18next";

import { Badge } from "#/components/ui/badge.tsx";

import type { TenonFormTagInputProps } from "../../../../types/tenon-form-tag.types.ts";
import { readTags, getTagConditions, getTagEntries } from "../../../../utils/tag-value.util.ts";
import { TenonFormValueSymbol } from "../../../tenon-form-value-symbol/tenon-form-value-symbol.tsx";

// Read-only preserves every raw occurrence and its non-color anomaly explanation without actions.
export function TagInputReadOnly({
  value,
  tone = "warning",
}: {
  value: unknown;
  tone?: TenonFormTagInputProps["feedbackTone"];
}) {
  const { t } = useTranslation(["common"]);
  const values = readTags(value);
  if (values.length === 0) {
    return <TenonFormValueSymbol type="empty" />;
  }
  const conditions = getTagConditions(values);
  return (
    <div className="tenon-form-tag-input" data-tone={tone}>
      <ul className="flex flex-wrap gap-2" aria-label={t("form.tags.list")}>
        {getTagEntries(values).map(({ value: entry, key, isDuplicate, isBlank }) => (
          <li key={key} className="max-w-full min-w-0">
            <Badge variant="secondary" data-slot="tag-chip" data-anomaly={isBlank || isDuplicate}>
              <span className="min-w-0 wrap-anywhere whitespace-pre-wrap">
                {entry.trim() === "" ? t("form.tags.empty") : entry}
              </span>
              {isDuplicate && (
                <span className="text-xs font-normal">{t("form.tags.repeated")}</span>
              )}
            </Badge>
          </li>
        ))}
      </ul>
      {conditions.length > 0 && (
        <p className="mt-2 text-sm">
          {conditions.map((condition) => t(`form.tags.${condition}`)).join(" · ")}
        </p>
      )}
    </div>
  );
}
