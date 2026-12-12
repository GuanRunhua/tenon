import { useForm } from "@tanstack/react-form";
import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";
import { z } from "zod";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type {
  DateCalendarSlot,
  DateInputSlot,
  TenonDateRange,
} from "#/components/tenon/tenon-form/types/tenon-form-date.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

// The TenonFormDatePicker and TenonFormDateRangePicker members on one native form, shared by the
// split date picker browser tests.

export type Model = {
  when: Date | null;
  day: string | null;
  period: TenonDateRange<Date>;
  days: TenonDateRange<string>;
  optional?: Date | null;
  required: Date;
  other: string;
};
export const ORIGINAL = new Date("2026-02-01T13:45:12.345Z");
export const DEFAULTS: Model = {
  when: ORIGINAL,
  day: "2026-02-01",
  period: { from: ORIGINAL, to: new Date("2026-02-20T13:45:00Z") },
  days: { from: "2026-02-01", to: "2026-02-20" },
  required: ORIGINAL,
  other: "original",
};
export const i18n = createI18n();
export const submissions: Model[] = [];
export const changes: unknown[] = [];
export const asyncCalls = vi.fn<() => void>();

// The mounted form's native API, as a business keeps it.
export const harness: {
  read: () => Model;
  isValid: () => boolean;
  submit: () => Promise<void>;
  reset: () => void;
  setWhen: (value: Date | null) => void;
  setDay: (value: string | null) => void;
  setOther: (value: string) => void;
  setDays: (value: Model["days"]) => void;
  receivedReadOnly: unknown;
} = {
  read: () => DEFAULTS,
  isValid: () => true,
  submit: () => Promise.resolve(),
  reset: () => {},
  setWhen: () => {},
  setDay: () => {},
  setOther: () => {},
  setDays: () => {},
  receivedReadOnly: undefined,
};

// Run after each test.
export function resetHarness() {
  submissions.length = 0;
  changes.length = 0;
  asyncCalls.mockClear();
  harness.receivedReadOnly = undefined;
}

export type HarnessProps = {
  format?: string | null;
  timeZone?: string | null;
  fieldFormat?: string;
  inputSlot?: DateInputSlot;
  fromInputSlot?: DateInputSlot;
  toInputSlot?: DateInputSlot;
  calendarSlot?: DateCalendarSlot;
  readOnly?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  allowClear?: boolean;
  allowOpenRange?: boolean;
  minDate?: string | null;
  maxDate?: string | null;
  fieldAsync?: () => Promise<void>;
  formAsync?: () => Promise<void>;
  customReadOnly?: boolean;
  placeholder?: string;
  openOnFocus?: boolean;
  // The form's own width, so layout follows real measurement.
  width?: number;
};

// Exercise the production instance-bound members and native APIs, without injecting control state.
function Harness({
  format = "yyyy-MM-dd",
  timeZone = "UTC",
  fieldFormat,
  inputSlot,
  fromInputSlot,
  toInputSlot,
  calendarSlot,
  readOnly,
  disabled,
  hidden,
  allowClear = true,
  allowOpenRange,
  minDate,
  maxDate,
  fieldAsync,
  formAsync,
  customReadOnly,
  placeholder,
  openOnFocus,
  width,
}: HarnessProps) {
  const form = useForm({
    defaultValues: DEFAULTS,
    validators: {
      onSubmitAsync: async () => {
        await formAsync?.();
        return undefined;
      },
    },
    onSubmit: ({ value }) => {
      submissions.push(value);
    },
  });
  const { TenonFormDatePicker, TenonFormDateRangePicker, TenonFormInput } =
    useTenonFormFields(form);
  useEffect(() => {
    harness.read = () => form.state.values;
    harness.isValid = () => form.state.isValid;
    harness.submit = () => form.handleSubmit();
    harness.reset = () => form.reset();
    harness.setWhen = (value) => form.setFieldValue("when", value);
    harness.setDay = (value) => form.setFieldValue("day", value);
    harness.setOther = (value) => form.setFieldValue("other", value);
    harness.setDays = (value) => form.setFieldValue("days", value);
  }, [form]);
  return (
    <div style={width === undefined ? undefined : { width }}>
      {/* Above the form, so an open calendar never covers it. */}
      <button type="button">Outside</button>
      <TenonFormConfigProvider date={{ format: "dd/MM/yyyy", timeZone: "Australia/Sydney" }}>
        <TenonForm
          form={form}
          date={{ format: format ?? undefined, timeZone: timeZone ?? undefined }}
          readOnly={readOnly}
          disabled={disabled}
        >
          <TenonFormDatePicker
            openOnFocus={openOnFocus}
            name="when"
            format={fieldFormat}
            slotProps={{ control: inputSlot, calendar: calendarSlot }}
            label="When"
            allowClear={allowClear}
            minDate={minDate}
            maxDate={maxDate}
            hidden={hidden}
            placeholder={placeholder}
            asyncAlways
            validators={{
              onSubmit: z.date().nullable(),
              onSubmitAsync: async () => {
                asyncCalls();
                await fieldAsync?.();
                return undefined;
              },
            }}
            listeners={{
              onChange: ({ value }) => {
                changes.push(value);
              },
            }}
            renderReadOnly={
              customReadOnly
                ? ({ value }) => {
                    harness.receivedReadOnly = value;
                    return "raw renderer";
                  }
                : undefined
            }
            description="Persistent business description"
          />
          <TenonFormDatePicker
            name="day"
            openOnFocus={openOnFocus}
            label="Day"
            valueType="string"
            allowClear={allowClear}
          />
          <TenonFormDatePicker name="required" label="Required" />
          <TenonFormDatePicker name="optional" label="Optional" allowClear />
          <TenonFormDateRangePicker
            name="period"
            label="Period"
            allowClear={allowClear}
            allowOpenRange={allowOpenRange}
          />
          <TenonFormDateRangePicker
            openOnFocus={openOnFocus}
            name="days"
            slotProps={{ fromInput: fromInputSlot, toInput: toInputSlot }}
            valueType="string"
            label="Days"
            allowClear={allowClear}
            allowOpenRange={allowOpenRange}
            minDate={minDate}
            maxDate={maxDate}
          />
          <TenonFormInput name="other" label="Other" />
          <button type="submit">Save</button>
          <button type="button" onClick={() => form.reset()}>
            Reset
          </button>
        </TenonForm>
      </TenonFormConfigProvider>
    </div>
  );
}

let screen: RenderResult | undefined;
export async function mount(props: HarnessProps = {}) {
  screen = await render(
    <I18nextProvider i18n={i18n}>
      <Harness {...props} />
    </I18nextProvider>,
  );
  await expect.poll(() => document.querySelector("[data-tenon-form-loading]")).toBeNull();
}
// Renders the same form again with new props, as a page does.
export async function update(props: HarnessProps = {}) {
  await screen?.rerender(
    <I18nextProvider i18n={i18n}>
      <Harness {...props} />
    </I18nextProvider>,
  );
}

export type FieldName =
  | "when"
  | "day"
  | "required"
  | "optional"
  | "period.from"
  | "period.to"
  | "days.from"
  | "days.to";
const FIELD_LABELS: Record<FieldName, string> = {
  when: "When",
  day: "Day",
  required: "Required",
  optional: "Optional",
  "period.from": "Period Start date",
  "period.to": "Period End date",
  "days.from": "Days Start date",
  "days.to": "Days End date",
};
// A date text input, named by its field label and, in a range, its endpoint.
export function field(name: FieldName): Locator {
  return page.getByRole("textbox", { name: FIELD_LABELS[name], exact: true });
}
export function inputElement(name: FieldName): HTMLInputElement {
  const element = field(name).element();
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Missing input ${name}`);
  }
  return element;
}
// The calendar icon button of the field holding the named input.
export function calendarButton(name: FieldName): Locator {
  return fieldControl(name).getByRole("button", { name: "Open calendar", exact: true });
}
export function clearButton(name: FieldName): Locator {
  return fieldControl(name).getByRole("button", { name: "Clear dates", exact: true });
}
// The input group of a field holds its inputs and actions; no role names it.
function fieldControl(name: FieldName): Locator {
  const group = inputElement(name).closest("[data-slot=input-group]");
  if (!(group instanceof HTMLElement)) {
    throw new Error(`Missing input group for ${name}`);
  }
  return page.elementLocator(group);
}
export const otherInput = page.getByRole("textbox", { name: "Other", exact: true });
export const saveButton = page.getByRole("button", { name: "Save", exact: true });
export const outsideButton = page.getByRole("button", { name: "Outside", exact: true });
// The open calendar popup; a closing one keeps its node, without `data-open`, until its exit ends.
export function openPopup() {
  return document.querySelector("[data-slot=popover-content][data-open]");
}
// Any mounted calendar, open or still closing.
export function anyCalendar() {
  return document.querySelector("[data-slot=calendar]");
}
// A day of the open calendar, by its ISO key; react-day-picker names days by long localized dates.
export async function dayButton(key: string): Promise<Locator> {
  const selector = `[data-slot=popover-content][data-open] td[data-day="${key}"] button`;
  await expect.poll(() => document.querySelector(selector)).toBeInstanceOf(HTMLButtonElement);
  const element = document.querySelector(selector);
  if (!(element instanceof HTMLButtonElement)) {
    throw new Error(`Missing day ${key}`);
  }
  return page.elementLocator(element);
}
// The point just after a date input's first `index` characters, where a pointer press puts the caret.
export function caretPoint(name: FieldName, index: number) {
  const element = inputElement(name);
  const style = getComputedStyle(element);
  const context = document.createElement("canvas").getContext("2d");
  if (!context) {
    throw new Error("Missing canvas context");
  }
  context.font = style.font;
  const before = context.measureText(element.value.slice(0, index)).width;
  const next = context.measureText(element.value.slice(index, index + 1)).width;
  return {
    x: parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft) + before + next / 4,
    y: element.offsetHeight / 2,
  };
}
export function deferred() {
  let finish: () => void = () => {
    throw new Error("Promise not initialized");
  };
  const promise = new Promise<void>((resolve) => {
    finish = resolve;
  });
  return { promise, finish };
}
