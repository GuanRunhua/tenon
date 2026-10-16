import { NumberField } from "@base-ui/react/number-field";
import { RiAddLine, RiSubtractLine } from "@remixicon/react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";

import { useSettingsPanel } from "../../hooks/use-settings-panel.ts";
import type { SettingsControlAvailability } from "../../types/settings-controls.types.ts";
import { SettingsRow } from "../settings-row/settings-row.tsx";

type SettingsNumberProps = SettingsControlAvailability & {
  label: string;
  value: number | null;
  min: number;
  max: number;
  step: number;
  onPreview: (value: number) => void;
  onCommit: () => void;
  onAuto?: () => void;
  autoLabel?: "auto" | "follow";
  actual?: number;
  defaultValue?: number;
  isThemeBundle?: boolean;
};

// The primitive owns numeric text/steps; the existing editor coalesces legal preview values.
export function SettingsNumber({
  label,
  value,
  min,
  max,
  step,
  onPreview,
  onCommit,
  onAuto,
  autoLabel = "auto",
  disabled,
  readOnly,
  reason,
  reasonId,
  note,
  actual,
  defaultValue = min,
  isThemeBundle = false,
}: SettingsNumberProps) {
  const { t, i18n } = useTranslation(["common"]);
  const scope = useSettingsPanel();
  const draftEpoch = isThemeBundle ? scope.colorDraftEpoch : scope.generalDraftEpoch;
  const [previousEpoch, setPreviousEpoch] = useState(draftEpoch);
  const [isInvalid, setIsInvalid] = useState(false);
  const [isEditingAuto, setIsEditingAuto] = useState(false);
  if (previousEpoch !== draftEpoch) {
    setPreviousEpoch(draftEpoch);
    setIsInvalid(false);
    setIsEditingAuto(false);
  }
  const shownValue = value ?? actual ?? defaultValue;
  const isAuto = value === null;
  const autoDescriptionId = useId();
  return (
    <SettingsRow
      label={label}
      note={note}
      reason={reason}
      reasonId={reasonId}
      error={isInvalid ? t("settings.invalidNumber", { min, max, step }) : undefined}
      actual={
        actual !== undefined && !isAuto && actual !== value
          ? t("settings.actualPixels", { value: Math.round(actual) })
          : undefined
      }
    >
      {({ labelId, describedBy }) => (
        <div className="settings-number flex items-center gap-1.5">
          {isAuto && (
            <span id={autoDescriptionId} className="sr-only">
              {t(`settings.${autoLabel}`)}
              {actual !== undefined &&
                ` · ${t("settings.actualPixels", { value: Math.round(actual) })}`}
            </span>
          )}
          {onAuto && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-form-action=""
              aria-label={`${label} ${t(`settings.${autoLabel}`)}`}
              aria-describedby={describedBy}
              aria-pressed={isAuto}
              disabled={disabled}
              aria-disabled={readOnly}
              className="settings-number-auto"
              onClick={() => {
                if (!readOnly) {
                  setIsEditingAuto(false);
                  setIsInvalid(false);
                  if (isAuto) {
                    const explicitValue = Math.min(
                      max,
                      Math.max(min, min + Math.round((shownValue - min) / step) * step),
                    );
                    onPreview(explicitValue);
                    onCommit();
                  } else {
                    onAuto();
                  }
                }
              }}
            >
              {t(`settings.${autoLabel}`)}
            </Button>
          )}
          <NumberField.Root
            key={draftEpoch}
            value={shownValue}
            min={min}
            max={max}
            step={step}
            smallStep={step}
            largeStep={step * 5}
            snapOnStep
            disabled={disabled}
            readOnly={readOnly}
            locale={i18n.language}
            onValueChange={(next, details) => {
              if (
                next === null ||
                !Number.isFinite(next) ||
                next < min ||
                next > max ||
                (next - min) % step !== 0
              ) {
                details.cancel();
                setIsInvalid(details.reason !== "input-blur" && details.event.type !== "focusout");
                return;
              }
              setIsInvalid(false);
              if (next === value) {
                return;
              }
              onPreview(next);
            }}
            onValueCommitted={(_next, details) => {
              if (details.reason === "input-blur" || details.reason === "input-clear") {
                onCommit();
              }
            }}
          >
            <NumberField.Group className="settings-number-group">
              <NumberField.Decrement
                aria-label={t("settings.decreaseValue", { label })}
                className="settings-number-button"
              >
                <RiSubtractLine aria-hidden="true" className="size-3.5" />
              </NumberField.Decrement>
              <NumberField.Input
                data-form-control=""
                aria-labelledby={labelId}
                aria-describedby={
                  [describedBy, isAuto ? autoDescriptionId : undefined].filter(Boolean).join(" ") ||
                  undefined
                }
                aria-invalid={isInvalid || undefined}
                className="settings-number-input"
                readOnly={readOnly || (isAuto && !isEditingAuto)}
                onPasteCapture={(event) => {
                  if (isAuto && !readOnly && !disabled) {
                    setIsEditingAuto(true);
                    event.currentTarget.readOnly = false;
                  }
                }}
                onKeyDown={(event) => {
                  // Lift Auto's display-only input before the browser performs the first actual edit.
                  if (
                    isAuto &&
                    !readOnly &&
                    !disabled &&
                    (((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v") ||
                      (!event.ctrlKey &&
                        !event.metaKey &&
                        (/^[0-9]$/.test(event.key) ||
                          event.key === "Backspace" ||
                          event.key === "Delete")))
                  ) {
                    setIsEditingAuto(true);
                    event.currentTarget.readOnly = false;
                  }
                  if (
                    !readOnly &&
                    !disabled &&
                    (event.key === "PageUp" || event.key === "PageDown")
                  ) {
                    // NumberField implements large steps with Shift+Arrow; retain Settings' Page keys through that path.
                    event.preventDefault();
                    event.currentTarget.dispatchEvent(
                      new KeyboardEvent("keydown", {
                        key: event.key === "PageUp" ? "ArrowUp" : "ArrowDown",
                        shiftKey: true,
                        bubbles: true,
                      }),
                    );
                  }
                  if (event.key === "Enter" && !isInvalid && !readOnly) {
                    onCommit();
                  }
                }}
                onBlur={() => {
                  setIsEditingAuto(false);
                  setIsInvalid(false);
                }}
              />
              <span
                aria-hidden="true"
                className="flex-none pr-0.5 pl-0.75 text-xs text-muted-foreground"
              >
                px
              </span>
              <NumberField.Increment
                aria-label={t("settings.increaseValue", { label })}
                className="settings-number-button"
              >
                <RiAddLine aria-hidden="true" className="size-3.5" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        </div>
      )}
    </SettingsRow>
  );
}
