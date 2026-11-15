import { RiCalendarLine } from "@remixicon/react";
import { format, isValid, parseISO } from "date-fns";
import { useRef, useState } from "react";
import type { SyntheticEvent } from "react";
import { enUS, zhCN } from "react-day-picker/locale";
import { useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { FormPresentation } from "#/components/form/form-presentation/form-presentation.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Calendar } from "#/components/ui/calendar.tsx";
import { FORM_CONTROL_CLASS, Input } from "#/components/ui/input.tsx";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "#/components/ui/popover.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

type DateRangeFilterProps = {
  label: string;
  value: (string | undefined)[];
  invalid: boolean;
  describedBy: string | undefined;
  onValueChange: (value: (string | undefined)[]) => void;
};

// Solid focus survives forced colors, which remove the primitive's shadow ring.
const FOCUS_CLASS_NAME =
  "outline-ring focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid forced-colors:focus-visible:outline-[Highlight]";

// Calendar-only strings are local dates; parseISO preserves years below 100 without a UTC shift.
function getCalendarDate(value: string | undefined) {
  if (!value) {
    return undefined;
  }
  const date = parseISO(value);
  return isValid(date) ? date : undefined;
}

// The calendar and native bounds both edit the existing query, with no second range draft.
export function DateRangeFilter({
  label,
  value,
  invalid,
  describedBy,
  onValueChange,
}: DateRangeFilterProps) {
  const { t, i18n } = useTranslation(["common"]);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const fromRef = useRef<HTMLInputElement>(null);
  const toRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [nativeFormId, setNativeFormId] = useState<string>();
  const from = getCalendarDate(value[0]);
  const to = getCalendarDate(value[1]);
  const title = t("lists.dateRange", { field: label });
  const text = `${value[0] || t("lists.from")} → ${value[1] || t("lists.to")}`;
  // Explicit native writes clear partial date parts even when their exposed value is already empty.
  function clearRange() {
    for (const input of [fromRef.current, toRef.current]) {
      if (input) {
        input.value = "";
      }
    }
    onValueChange([undefined, undefined]);
  }
  // The popup's public focus hook enters the current endpoint, today or its first available day.
  function getInitialFocus() {
    const popup = popupRef.current;
    return (
      popup?.querySelector<HTMLButtonElement>('[data-selected="true"] button') ??
      popup?.querySelector<HTMLButtonElement>('[data-today="true"] button') ??
      popup?.querySelector<HTMLButtonElement>('[role="gridcell"] button:not(:disabled)') ??
      false
    );
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setNativeFormId(triggerRef.current?.form?.id);
          setHasOpened(true);
        }
      }}
    >
      <PopoverTrigger
        render={
          <Button
            data-form-control=""
            ref={triggerRef}
            type="button"
            variant="outline"
            className={cn(
              "h-(--form-control-box-height,--spacing(10)) w-full min-w-0 justify-between py-(--form-control-padding-block,0px) text-(length:--form-control-font-size,var(--text-sm))/(--text-sm--line-height) font-normal [--button-min-height:var(--form-control-min-height)] pointer-coarse:h-(--form-control-box-height,--spacing(11))",
              // The filter field's control recipe replaces the outline variant's border and fills.
              "border-(--form-control-border,var(--border)) bg-(--form-control-background,var(--background)) hover:bg-(--form-control-background,var(--muted)) aria-expanded:bg-(--form-control-background,var(--muted)) dark:border-(--form-control-border,var(--input)) dark:bg-(--form-control-background,color-mix(in_oklab,var(--input)_30%,transparent)) dark:hover:bg-(--form-control-background,color-mix(in_oklab,var(--input)_50%,transparent))",
              FORM_CONTROL_CLASS,
              FOCUS_CLASS_NAME,
            )}
            aria-label={`${title}: ${text}`}
            aria-invalid={invalid}
            aria-describedby={describedBy}
          />
        }
      >
        <span className="truncate">{text}</span>
        <RiCalendarLine aria-hidden className="size-4 shrink-0" />
      </PopoverTrigger>
      <PopoverContent
        ref={popupRef}
        initialFocus={getInitialFocus}
        keepMounted={hasOpened}
        align="start"
        inert={!open}
        aria-hidden={!open}
        className={cn(
          // Seven 44px calendar cells fit even a 320px viewport with a four-pixel gutter.
          "@container/date-range max-h-(--available-height) w-[min(22rem,calc(100vw-0.5rem))] max-w-[calc(100vw-0.5rem)] gap-0 overflow-y-auto border border-transparent p-0",
          "forced-colors:border-[CanvasText] motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none",
        )}
      >
        <PopoverTitle className="sr-only">{title}</PopoverTitle>
        <Calendar
          mode="range"
          locale={i18n.language.toLowerCase().startsWith("zh") ? zhCN : enUS}
          defaultMonth={from ?? to}
          selected={from || to ? { from: from ?? to, to } : undefined}
          onSelect={(range) => {
            if (!range) {
              clearRange();
              return;
            }
            onValueChange([
              range.from ? format(range.from, "yyyy-MM-dd") : undefined,
              range.to ? format(range.to, "yyyy-MM-dd") : undefined,
            ]);
          }}
          className={cn(
            "mx-auto w-fit p-2 [--cell-size:40px] pointer-coarse:p-0 pointer-coarse:[--cell-size:var(--spacing-tn-touch)]",
            "[&_button]:focus-visible:outline-2 [&_button]:focus-visible:-outline-offset-2 [&_button]:focus-visible:outline-ring [&_button]:focus-visible:outline-solid [&_button]:forced-colors:focus-visible:outline-[Highlight]",
          )}
          classNames={{
            day_button:
              "forced-colors:outline-solid forced-colors:outline-[Highlight] forced-colors:-outline-offset-2 forced-colors:data-[range-start=true]:outline-2 forced-colors:data-[range-end=true]:outline-2 forced-colors:data-[range-middle=true]:outline-1 forced-colors:data-[selected-single=true]:outline-2",
          }}
        />
        <FormPresentation
          profile={{ layout: "vertical" }}
          className="grid grid-cols-1 gap-2 border-t p-3 @min-[20rem]/date-range:grid-cols-2"
        >
          {[
            { bound: "from", ref: fromRef },
            { bound: "to", ref: toRef },
          ].map((item, index) => {
            // Native date parts can emit only input/keyup/blur while the exposed value stays empty.
            function handleDateInput(event: SyntheticEvent<HTMLInputElement>) {
              const next =
                event.currentTarget.value === "" && !event.currentTarget.validity.badInput
                  ? undefined
                  : event.currentTarget.value;
              onValueChange(index === 0 ? [next, value[1]] : [value[0], next]);
            }
            return (
              <FormField
                key={item.bound}
                label={t(index === 0 ? "lists.from" : "lists.to")}
                accessibleLabel={t(index === 0 ? "lists.dateFrom" : "lists.dateTo", {
                  field: label,
                })}
                required={false}
                invalid={invalid}
              >
                <Input
                  ref={item.ref}
                  form={nativeFormId}
                  type="date"
                  className={FOCUS_CLASS_NAME}
                  aria-label={t(index === 0 ? "lists.dateFrom" : "lists.dateTo", { field: label })}
                  aria-describedby={describedBy}
                  value={value[index] ?? ""}
                  onInput={handleDateInput}
                  onKeyUp={handleDateInput}
                  onBlur={handleDateInput}
                />
              </FormField>
            );
          })}
          <Button
            data-form-action=""
            type="button"
            variant="ghost"
            className={cn("@min-[20rem]/date-range:col-span-2", FOCUS_CLASS_NAME)}
            onClick={clearRange}
          >
            {t("lists.clearDateRange")}
          </Button>
        </FormPresentation>
      </PopoverContent>
    </Popover>
  );
}
