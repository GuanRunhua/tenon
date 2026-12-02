import { NumberField } from "@base-ui/react/number-field";
import { RiAddLine, RiSubtractLine } from "@remixicon/react";
import { cn } from "cn";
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

// Pixel sizes are deliberate: the 14-20px root setting must not resize the 28px steps or 44px targets.
const GROUP_CLASS = cn(
  // settings-number-group marks a whole disabled field for the row's muted label in settings-sheet.css.
  "settings-number-group group/number flex h-(--form-control-height) flex-none items-center overflow-hidden rounded-md border border-input pointer-coarse:min-h-tn-touch",
  "focus-within:border-tn-brand-solid focus-within:ring-3 focus-within:ring-ring/50",
  "data-disabled:border-input data-disabled:bg-muted data-disabled:text-muted-foreground data-disabled:ring-0",
  // Forced colours remove the ring, so the group draws a system outline instead.
  "forced-colors:focus-within:border-[Highlight] forced-colors:focus-within:outline-2 forced-colors:focus-within:outline-offset-2 forced-colors:focus-within:outline-[Highlight] forced-colors:focus-within:outline-solid",
);
// Focus belongs to the group, so the input also overrides the entry's unlayered forced-colours outline.
const INPUT_CLASS =
  "h-full w-[3.2em] flex-none text-right text-sm tabular-nums outline-none read-only:text-muted-foreground pointer-coarse:min-h-tn-touch pointer-coarse:min-w-tn-touch forced-colors:focus-visible:outline-none!";
const STEP_BUTTON_CLASS = cn(
  "inline-flex h-full w-[28px] flex-none items-center justify-center text-muted-foreground pointer-coarse:min-h-tn-touch pointer-coarse:min-w-tn-touch",
  "enabled:hover:bg-muted enabled:hover:text-foreground",
  // A step disabled at its bound fades alone; a disabled field fades once on its wrapper.
  "disabled:opacity-40 group-data-disabled/number:disabled:opacity-100",
);

// Text that begins a legal value may still be completed, so its message waits for Enter.
function isLegalPrefix(text: string, min: number, max: number, step: number) {
  for (let legal = min; legal <= max; legal += step) {
    if (String(legal).startsWith(text)) {
      return true;
    }
  }
  return false;
}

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
  // "partial" text is refused but may still become legal; "invalid" text shows the row message.
  const [textStatus, setTextStatus] = useState<"legal" | "partial" | "invalid">("legal");
  const [isEditingAuto, setIsEditingAuto] = useState(false);
  if (previousEpoch !== draftEpoch) {
    setPreviousEpoch(draftEpoch);
    setTextStatus("legal");
    setIsEditingAuto(false);
  }
  // Refused text shows the message once it cannot become legal, and keeps it until legal text or blur.
  const refuseText = (text: string) => {
    setTextStatus((status) =>
      status === "invalid" || !isLegalPrefix(text, min, max, step) ? "invalid" : "partial",
    );
  };
  const shownValue = value ?? actual ?? defaultValue;
  const isAuto = value === null;
  const autoDescriptionId = useId();
  return (
    <SettingsRow
      label={label}
      note={note}
      reason={reason}
      reasonId={reasonId}
      error={textStatus === "invalid" ? t("settings.invalidNumber", { min, max, step }) : undefined}
      actual={
        actual !== undefined && !isAuto && actual !== value
          ? t("settings.actualPixels", { value: Math.round(actual) })
          : undefined
      }
    >
      {({ labelId, describedBy }) => (
        // settings-number marks this control for the row width rules in settings-sheet.css.
        <div className={cn("settings-number flex items-center gap-1.5", disabled && "opacity-45")}>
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
              // Important: these hold over the outline variant's hover, focus and dark colours and
              // over Button's disabled fade, since a disabled row fades once on its wrapper.
              className={cn(
                isAuto &&
                  !disabled &&
                  "border-tn-brand-solid! bg-tn-brand-selected! text-tn-brand-solid!",
                disabled && "border-input! bg-muted! text-muted-foreground! opacity-100!",
              )}
              onClick={() => {
                if (!readOnly) {
                  setIsEditingAuto(false);
                  setTextStatus("legal");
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
            // Typed text outside the range is refused below like off-grid text; steps still clamp.
            allowOutOfRange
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
                if (details.event.type !== "focusout") {
                  refuseText(next === null ? "" : String(next));
                }
                return;
              }
              setTextStatus("legal");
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
            <NumberField.Group className={GROUP_CLASS}>
              <NumberField.Decrement
                aria-label={t("settings.decreaseValue", { label })}
                className={STEP_BUTTON_CLASS}
              >
                <RiSubtractLine aria-hidden="true" className="size-3.5" />
              </NumberField.Decrement>
              <NumberField.Input
                aria-labelledby={labelId}
                aria-describedby={
                  [describedBy, isAuto ? autoDescriptionId : undefined].filter(Boolean).join(" ") ||
                  undefined
                }
                aria-invalid={textStatus === "invalid" || undefined}
                className={INPUT_CLASS}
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
                  if (event.key === "Enter" && !readOnly) {
                    if (textStatus === "legal") {
                      onCommit();
                    } else {
                      setTextStatus("invalid");
                    }
                  }
                }}
                onChange={(event) => {
                  // The primitive cannot parse a sign or separator alone, so it sends no value
                  // change; other text is judged by its parsed value, after the primitive keeps it.
                  const text = event.currentTarget.value;
                  if (/^[-+.,]+$/.test(text)) {
                    refuseText(text);
                  }
                }}
                onBlur={() => {
                  setIsEditingAuto(false);
                  // Leaving refused text re-renders, so the primitive shows the last legal value again.
                  setTextStatus("legal");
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
                className={STEP_BUTTON_CLASS}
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
