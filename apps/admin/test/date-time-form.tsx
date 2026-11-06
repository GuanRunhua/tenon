import { useForm } from "@tanstack/react-form";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";

import { TenonFormConfigContext } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import {
  TenonFormStepContext,
  TENON_FORM_IDLE_STEP,
} from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type {
  TenonDateConfig,
  TenonDateRange,
} from "#/components/tenon/tenon-form/types/tenon-form-date.types.ts";
import type {
  TemporalPickerProps,
  TimePrecision,
} from "#/components/tenon/tenon-form/types/tenon-form-time.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

// One TenonFormDatePicker or TenonFormDateRangePicker with `showTime` on a native form, with the
// actual native model and context, shared by the split date-time browser tests. String mode never
// needs a Date member mounted.

export type Model = {
  date: Date | null;
  local: string | null;
  period: TenonDateRange<Date>;
  locals: TenonDateRange<string>;
  absent?: TenonDateRange<Date> | null;
};
export const ORIGINAL = new Date("2026-02-01T03:45:12.345Z");
export const DEFAULTS: Model = {
  date: ORIGINAL,
  local: "2026-02-01T10:00",
  period: { from: ORIGINAL, to: new Date("2026-02-01T04:45:00Z") },
  locals: { from: "2026-02-01T10:00", to: "2026-02-01T11:00" },
};
const i18n = createI18n();
export const changes = vi.fn<(value: unknown) => void>();
export const blurs = vi.fn<() => void>();
export const submissions: Model[] = [];
type Inspection = { date: unknown; local: unknown; canSubmit: boolean; isValid: boolean };
// The mounted form's native API, and the workflow lock that `canInteract` reads at event time.
export const harness: {
  read: () => Model;
  inspect: () => Inspection;
  submit: () => Promise<void>;
  setDate: (value: Date | null) => void;
  setLocal: (value: string | null) => void;
  setPeriod: (value: TenonDateRange<Date>) => void;
  locked: boolean;
} = {
  read: () => DEFAULTS,
  inspect: () => ({ date: undefined, local: undefined, canSubmit: true, isValid: true }),
  submit: () => Promise.resolve(),
  setDate: () => {},
  setLocal: () => {},
  setPeriod: () => {},
  locked: false,
};

// Run after each test.
export function resetHarness() {
  changes.mockClear();
  blurs.mockClear();
  submissions.length = 0;
  harness.locked = false;
}

export type Props = TemporalPickerProps & {
  kind?: "date" | "string";
  range?: boolean;
  absent?: boolean;
  precision?: TimePrecision;
  zone?: string;
  format?: string;
  inherited?: TenonDateConfig;
  min?: Date | string;
  max?: Date | string;
  disabled?: boolean;
  readOnly?: boolean;
  locked?: boolean;
  capture?: () => void;
  allowClear?: boolean;
  validateSubmit?: () => Promise<undefined>;
  validateBlur?: () => string | undefined;
  validateBlurAsync?: () => Promise<string | undefined>;
  validateChange?: () => undefined;
};

function Harness({
  kind = "date",
  range,
  absent,
  precision,
  zone = "Australia/Sydney",
  format = "yyyy-MM-dd",
  inherited,
  min,
  max,
  disabled,
  readOnly,
  locked = false,
  capture,
  allowClear = true,
  validateSubmit,
  validateBlur,
  validateBlurAsync,
  validateChange,
  ...opening
}: Props) {
  const form = useForm({
    defaultValues: DEFAULTS,
    validators: { onSubmitAsync: validateSubmit },
    onSubmit: ({ value }) => {
      submissions.push(value);
    },
  });
  const { TenonFormDatePicker: Single, TenonFormDateRangePicker: Range } = useTenonFormFields(form);
  useEffect(() => {
    harness.read = () => form.state.values;
    harness.inspect = () => ({
      date: form.getFieldMeta("date"),
      local: form.getFieldMeta("local"),
      canSubmit: form.state.canSubmit,
      isValid: form.state.isValid,
    });
    harness.submit = () => form.handleSubmit();
    harness.setDate = (value) => form.setFieldValue("date", value);
    harness.setLocal = (value) => form.setFieldValue("local", value);
    harness.setPeriod = (value) => form.setFieldValue("period", value);
  }, [form]);
  const common = {
    label: "Appointment",
    showTime: true,
    precision,
    format,
    timeZone: inherited ? undefined : zone,
    minDate: min,
    maxDate: max,
    allowClear,
    asyncAlways: validateBlurAsync !== undefined,
    validators: { onBlur: validateBlur, onBlurAsync: validateBlurAsync, onChange: validateChange },
    ...opening,
    listeners: {
      onChange: ({ value }: { value: unknown }) => changes(value),
      onBlur: () => blurs(),
    },
  };
  let member: ReactNode;
  if (absent) {
    member = <Range {...common} name="absent" />;
  } else if (range && kind === "date") {
    member = <Range {...common} name="period" />;
  } else if (range) {
    member = <Range {...common} name="locals" valueType="string" />;
  } else if (kind === "date") {
    member = <Single {...common} name="date" />;
  } else {
    member = <Single {...common} name="local" valueType="string" />;
  }
  return (
    <TenonForm form={form} disabled={disabled} readOnly={readOnly} onClickCapture={capture}>
      {/* Above the field, so an open calendar never covers them. */}
      <button type="submit">Save</button>
      <button type="reset">Reset</button>
      <button type="button">Outside</button>
      <TenonFormConfigContext.Provider value={{ disabled, readOnly, date: inherited }}>
        <TenonFormStepContext.Provider
          value={{ ...TENON_FORM_IDLE_STEP, isLocked: locked, canInteract: () => !harness.locked }}
        >
          {member}
        </TenonFormStepContext.Provider>
      </TenonFormConfigContext.Provider>
    </TenonForm>
  );
}

let screen: RenderResult | undefined;
export async function mount(props: Props = {}) {
  screen = await render(
    <I18nextProvider i18n={i18n}>
      <Harness {...props} />
    </I18nextProvider>,
  );
}
// Renders the same form again with new props, as a page does.
export async function update(props: Props = {}) {
  await screen?.rerender(
    <I18nextProvider i18n={i18n}>
      <Harness {...props} />
    </I18nextProvider>,
  );
}

export type FieldName =
  | "date"
  | "local"
  | "period.from"
  | "period.to"
  | "locals.from"
  | "locals.to"
  | "absent.from";
// A date-time text input, named by its field label and, in a range, its endpoint.
export function field(name: FieldName = "date"): Locator {
  let endpoint = "";
  if (name.endsWith(".from")) {
    endpoint = " Start date and time";
  } else if (name.endsWith(".to")) {
    endpoint = " End date and time";
  }
  return page.getByRole("textbox", { name: `Appointment${endpoint}`, exact: true });
}
export function inputElement(name: FieldName = "date"): HTMLInputElement {
  const element = field(name).element();
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Missing input ${name}`);
  }
  return element;
}
export function button(name: string): Locator {
  return page.getByRole("button", { name, exact: true });
}
// The open calendar popup; a closing one keeps its node, without `data-open`, until its exit ends.
export function popup() {
  return document.querySelector("[data-slot=popover-content][data-open]");
}
// Any mounted popup, open or still closing.
export function anyPopup() {
  return document.querySelector("[data-slot=popover-content]");
}
// A day of the open calendar, by its ISO key; react-day-picker names days by long localized dates.
export function dayButton(key: string): Locator {
  const element = document.querySelector(
    `[data-slot=popover-content][data-open] td[data-day="${key}"] button`,
  );
  if (!(element instanceof HTMLButtonElement)) {
    throw new Error(`Missing day ${key}`);
  }
  return page.elementLocator(element);
}
// Opens the calendar when it is closed, then presses Confirm.
export async function confirm() {
  if (!popup()) {
    await userEvent.click(button("Open calendar"));
  }
  await userEvent.click(button("Confirm"));
}
