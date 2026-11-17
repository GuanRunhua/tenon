import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";

import type { TimePrecision, TimeUnit } from "../../types/tenon-form-time.types.ts";

type TimePanelProps = {
  value: string;
  precision: TimePrecision;
  disabled?: boolean;
  onChange: (part: TimeUnit, unit: string) => void;
};
const CLOCK_PARTS = ["hour", "minute", "second"] as const;

// Unbound clock columns preserve missing units until the user completes them; no midnight is invented.
export function TimePanel({ value, precision, disabled, onChange }: TimePanelProps) {
  const { t } = useTranslation(["common"]);
  const root = useRef<HTMLDivElement | null>(null);
  const [focusedUnits, setFocusedUnits] = useState<Partial<Record<number, number>>>({});
  const parts = value.split(":");
  const count = precision === "second" ? 3 : 2;
  // Reveal selected units on opening and edits without moving the input's focus.
  useEffect(() => {
    root.current
      ?.querySelectorAll<HTMLButtonElement>("button[aria-pressed='true']")
      .forEach((button) => button.scrollIntoView?.({ block: "nearest", inline: "nearest" }));
  }, [value]);
  return (
    <div
      ref={root}
      className="tenon-time-panel flex min-h-0 gap-2"
      role="group"
      aria-label={t("form.time.choose")}
    >
      {CLOCK_PARTS.slice(0, count).map((part, column) => {
        const maximum = column === 0 ? 24 : 60;
        const selected =
          parts[column] && /^\d{2}$/.test(parts[column]) && Number(parts[column]) < maximum
            ? Number(parts[column])
            : undefined;
        return (
          <div key={part} className="flex min-w-14 flex-1 flex-col gap-1">
            <span className="text-center text-xs text-muted-foreground">
              {t(`form.time.${part}`)}
            </span>
            {/* One column bounds intrinsic width before popup placement measures the list. */}
            <div
              role="group"
              aria-label={t(`form.time.${part}`)}
              className="grid max-h-52 overflow-y-auto overscroll-contain p-1"
            >
              {Array.from({ length: maximum }, (_, number) => {
                const text = String(number).padStart(2, "0");
                return (
                  <Button
                    key={number}
                    type="button"
                    variant={selected === number ? "default" : "ghost"}
                    // A column row keeps the absolute 44px touch height on coarse pointers.
                    className="w-full tabular-nums pointer-coarse:min-h-tn-touch"
                    disabled={disabled}
                    aria-label={`${t(`form.time.${part}`)} ${text}`}
                    aria-pressed={selected === number}
                    tabIndex={number === (focusedUnits[column] ?? selected ?? 0) ? 0 : -1}
                    data-clock-column={column}
                    data-clock-unit={number}
                    onFocus={(event) => {
                      setFocusedUnits((previous) => ({ ...previous, [column]: number }));
                      event.currentTarget.scrollIntoView?.({ block: "nearest" });
                    }}
                    onKeyDown={(event) => {
                      let nextColumn = column;
                      let nextUnit = number;
                      if (event.key === "ArrowDown") {
                        nextUnit = (number + 1) % maximum;
                      } else if (event.key === "ArrowUp") {
                        nextUnit = (number + maximum - 1) % maximum;
                      } else if (event.key === "Home") {
                        nextUnit = 0;
                      } else if (event.key === "End") {
                        nextUnit = maximum - 1;
                      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                        nextColumn = Math.min(
                          count - 1,
                          Math.max(0, column + (event.key === "ArrowLeft" ? -1 : 1)),
                        );
                        const target = Number(parts[nextColumn]);
                        nextUnit =
                          Number.isInteger(target) &&
                          target >= 0 &&
                          target < (nextColumn === 0 ? 24 : 60)
                            ? target
                            : 0;
                      } else {
                        return;
                      }
                      event.preventDefault();
                      root.current
                        ?.querySelector<HTMLButtonElement>(
                          `[data-clock-column="${nextColumn}"][data-clock-unit="${nextUnit}"]`,
                        )
                        ?.focus();
                    }}
                    onClick={() => onChange(part, text)}
                  >
                    {text}
                  </Button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
