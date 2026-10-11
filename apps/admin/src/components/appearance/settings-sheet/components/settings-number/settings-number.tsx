import { Field } from "@base-ui/react/field";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Slider } from "#/components/ui/slider.tsx";

import type { SettingsControlAvailability } from "../../types/settings-controls.types.ts";
export function SettingsNumber({
  label,
  value,
  min,
  max,
  step,
  onPreview,
  onCommit,
  onAuto,
  disabled,
  readOnly,
  reason,
  actual,
}: SettingsControlAvailability & {
  label: string;
  value: number | null;
  min: number;
  max: number;
  step: number;
  onPreview: (value: number) => void;
  onCommit: () => void;
  onAuto?: () => void;
  actual?: number;
}) {
  const id = useId();
  const outputId = `${id}-value`;
  const helpId = `${id}-help`;
  const describedBy = [outputId, reason ? helpId : undefined].filter(Boolean).join(" ");
  const { t } = useTranslation(["common"]);
  const sliderValue =
    value ??
    (actual === undefined
      ? min
      : Math.min(max, Math.max(min, min + Math.round((actual - min) / step) * step)));
  return (
    <FormField label={label} labelId={id} required={false} disabled={disabled}>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <Field.Description id={outputId} render={<output aria-live="off" />}>
          {value === null ? t("settings.auto") : t("settings.pixels", { value })}
          {actual !== undefined &&
            ` · ${t("settings.actualPixels", { value: Math.round(actual) })}`}
        </Field.Description>
        {onAuto && (
          <Button
            data-form-action=""
            type="button"
            size="sm"
            variant="ghost"
            disabled={disabled}
            aria-describedby={describedBy}
            aria-pressed={value === null}
            aria-disabled={readOnly}
            onClick={() => {
              if (!readOnly) {
                onAuto();
              }
            }}
          >
            {t("settings.auto")}
          </Button>
        )}
      </div>
      <Slider
        className="settings-slider"
        aria-labelledby={id}
        value={[sliderValue]}
        min={min}
        max={max}
        step={step}
        largeStep={step * 5}
        disabled={disabled}
        aria-disabled={readOnly || disabled}
        onValueChange={(next) => {
          const number = Array.isArray(next) ? next[0] : next;
          if (!readOnly && typeof number === "number") {
            onPreview(number);
          }
        }}
        onValueCommitted={onCommit}
      />
      {reason && (
        <Field.Description id={helpId} render={<p />} className="text-xs text-muted-foreground">
          {reason}
        </Field.Description>
      )}
    </FormField>
  );
}
