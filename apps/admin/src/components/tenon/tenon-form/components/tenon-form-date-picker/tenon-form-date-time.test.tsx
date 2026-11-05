// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { format } from "date-fns";
import type { ReactNode } from "react";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { TenonFormConfigContext } from "../../hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonFormStepContext, TENON_FORM_IDLE_STEP } from "../../hooks/use-tenon-form-scope.ts";
import { TenonForm } from "../../tenon-form.tsx";
import type { TenonDateConfig, TenonDateRange } from "../../types/tenon-form-date.types.ts";
import type { TemporalPickerProps, TimePrecision } from "../../types/tenon-form-time.types.ts";

type Model = {
  date: Date | null;
  local: string | null;
  period: TenonDateRange<Date>;
  locals: TenonDateRange<string>;
  absent?: TenonDateRange<Date> | null;
};
const ORIGINAL = new Date("2026-02-01T03:45:12.345Z");
const DEFAULTS: Model = {
  date: ORIGINAL,
  local: "2026-02-01T10:00",
  period: { from: ORIGINAL, to: new Date("2026-02-01T04:45:00Z") },
  locals: { from: "2026-02-01T10:00", to: "2026-02-01T11:00" },
};
const i18n = createI18n();
const changes = vi.fn<(value: unknown) => void>();
const blurs = vi.fn<() => void>();
const submissions: Model[] = [];
let root: ReturnType<typeof createRoot> | undefined;
let read: () => Model;
let inspect: () => { date: unknown; local: unknown; canSubmit: boolean; isValid: boolean };
let submit: () => Promise<void>;
let setDate: (value: Date | null) => void;
let setLocal: (value: string | null) => void;
let setPeriod: (value: TenonDateRange<Date>) => void;
const live = { locked: false };
type Props = TemporalPickerProps & {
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

// The fixture uses the actual native model and context; string mode never needs a Date member mounted.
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
    read = () => form.state.values;
    inspect = () => ({
      date: form.getFieldMeta("date"),
      local: form.getFieldMeta("local"),
      canSubmit: form.state.canSubmit,
      isValid: form.state.isValid,
    });
    submit = () => form.handleSubmit();
    setDate = (value) => form.setFieldValue("date", value);
    setLocal = (value) => form.setFieldValue("local", value);
    setPeriod = (value) => form.setFieldValue("period", value);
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
      <TenonFormConfigContext.Provider value={{ disabled, readOnly, date: inherited }}>
        <TenonFormStepContext.Provider
          value={{ ...TENON_FORM_IDLE_STEP, isLocked: locked, canInteract: () => !live.locked }}
        >
          {member}
        </TenonFormStepContext.Provider>
      </TenonFormConfigContext.Provider>
      <button type="submit">Save</button>
      <button type="reset">Reset</button>
      <button type="button">Outside</button>
    </TenonForm>
  );
}
async function render(props: Props = {}) {
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <Harness {...props} />
      </I18nextProvider>,
    ),
  );
}
async function mount(props: Props = {}) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await render(props);
}
// Lets the native form's validation timers and React run until the assertion holds.
async function settle(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}
function input(name = "date") {
  const result = document.querySelector(`input[name="${name}"]`);
  if (!(result instanceof HTMLInputElement)) {
    throw new Error(`Missing ${name}`);
  }
  return result;
}
function button(label: string) {
  const result = [...document.querySelectorAll("button")].find(
    (element) => element.getAttribute("aria-label") === label || element.textContent === label,
  );
  if (!result) {
    throw new Error(`Missing ${label}`);
  }
  return result;
}
async function click(label: string) {
  await act(async () => button(label).click());
}
async function confirm() {
  if (!popup()) {
    await click("Open calendar");
  }
  await click("Confirm");
}
async function type(raw: string, name = "date") {
  const element = input(name);
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  await act(async () => {
    element.focus();
    descriptor?.set?.call(element, raw);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function chooseDay(day: string) {
  const element = document.querySelector(`td[data-day="${day}"] button`);
  if (!(element instanceof HTMLButtonElement)) {
    throw new Error(`Missing day ${day}`);
  }
  await act(async () => element.click());
}
async function escape(element: Element) {
  await act(async () =>
    element.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
}
function popup() {
  return document.querySelector("[data-slot=popover-content][data-open]");
}
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  changes.mockClear();
  blurs.mockClear();
  submissions.length = 0;
  live.locked = false;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("stages a complete edit, blocks active pending submission and commits once through Confirm", async () => {
  await mount();
  await type("2026-02-02 11:30");
  expect(read().date).toBe(ORIGINAL);
  expect(changes).not.toHaveBeenCalled();
  await act(async () => submit());
  await act(async () => input().form?.requestSubmit());
  expect(submissions).toHaveLength(0);
  await confirm();
  expect(read().date?.toISOString()).toBe("2026-02-02T00:30:00.000Z");
  expect(changes).toHaveBeenCalledOnce();
  expect(popup()).toBeNull();
  expect(submissions).toHaveLength(0);
  await act(async () => submit());
  expect(submissions.at(-1)?.date).toBe(read().date);
});

it("cancels pending edits only through Escape and keeps them after outside dismissal", async () => {
  await mount();
  await type("2026-02-02 11:30");
  await escape(input());
  expect(read().date).toBe(ORIGINAL);
  expect(input().value).toBe("2026-02-01 14:45");
  await act(async () => submit());
  expect(submissions.at(-1)?.date).toBe(ORIGINAL);
  await type("2026-02-01 14:");
  await act(async () => button("Outside").focus());
  expect(popup()).toBeNull();
  expect(input().value).toBe("2026-02-01 14:");
  await act(async () => submit());
  expect(submissions).toHaveLength(1);
  await escape(input());
  expect(input().value).toBe("2026-02-01 14:45");
  await act(async () => submit());
  expect(submissions).toHaveLength(2);
});

it("leaves Escape to parent dialogs when the closed editor has no pending edit", async () => {
  await mount({ openOnFocus: false });
  const parent = vi.fn<() => void>();
  document.addEventListener("keydown", parent);
  try {
    await act(async () => input().focus());
    await escape(input());
    expect(parent).toHaveBeenCalledOnce();
    await type("2026-02-02 11:30");
    await escape(input());
    expect(parent).toHaveBeenCalledOnce();
    expect(input().value).toBe("2026-02-01 14:45");
    await escape(input());
    expect(parent).toHaveBeenCalledTimes(2);
  } finally {
    document.removeEventListener("keydown", parent);
  }
});

it("confirms a valid pending edit on Enter without submitting and keeps an unfinished one", async () => {
  await mount();
  const enter = () =>
    act(async () =>
      input().dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      ),
    );
  await type("2026-02-02 11:");
  await enter();
  expect(read().date).toBe(ORIGINAL);
  expect(popup()).not.toBeNull();
  expect(inspect()).toMatchObject({ isValid: false, canSubmit: false });
  await type("2026-02-02 11:30");
  await enter();
  expect(read().date?.toISOString()).toBe("2026-02-02T00:30:00.000Z");
  expect(changes).toHaveBeenCalledOnce();
  expect(popup()).toBeNull();
  expect(submissions).toHaveLength(0);
});

it("keeps an unfinished open-panel selection quiet until the panel closes", async () => {
  await mount();
  await act(async () => setDate(null));
  await click("Open calendar");
  const day = document.querySelector("td[data-day] button:not([disabled])");
  if (!(day instanceof HTMLButtonElement)) {
    throw new Error("Missing selectable day");
  }
  await act(async () => day.click());
  expect(read().date).toBeNull();
  expect(inspect()).toMatchObject({ isValid: true });
  expect(button("Confirm").disabled).toBe(true);
  await act(async () => button("Outside").focus());
  expect(popup()).toBeNull();
  expect(inspect()).toMatchObject({ isValid: false, canSubmit: false });
  await act(async () => submit());
  expect(submissions).toHaveLength(0);
});

it.each([true, false])(
  "reports one emptied range endpoint as an unfinished pair (allowClear %s)",
  async (allowClear) => {
    await mount({ range: true, allowClear });
    await type("", "period.to");
    expect(button("Confirm").disabled).toBe(true);
    await act(async () => button("Outside").focus());
    expect(document.body.textContent).toContain("Choose both a start and an end date and time.");
    expect(read().period).toBe(DEFAULTS.period);
  },
);

it("marks the browser-local today for zone-free strings", async () => {
  // Sydney's 07:00 on 11 Feb is still 10 Feb in UTC.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-02-10T20:00:00Z"));
  try {
    await mount({ kind: "string" });
    await click("Open calendar");
    const today = document.querySelector("td[data-today]")?.getAttribute("data-day");
    expect(today).toBe(format(new Date(), "yyyy-MM-dd"));
  } finally {
    vi.useRealTimers();
  }
});

it("keeps both range endpoints pending and confirms one atomic range", async () => {
  await mount({ range: true });
  await type("2026-02-02 11:30", "period.from");
  await type("2026-02-03 12:45", "period.to");
  expect(read().period).toBe(DEFAULTS.period);
  expect(changes).not.toHaveBeenCalled();
  await confirm();
  expect(read().period.from?.toISOString()).toBe("2026-02-02T00:30:00.000Z");
  expect(read().period.to?.toISOString()).toBe("2026-02-03T01:45:00.000Z");
  expect(changes).toHaveBeenCalledOnce();
});

it("preserves an untouched finer Date through display, no-op typing, calendar choice and submission", async () => {
  await mount();
  expect(input().value).toBe("2026-02-01 14:45");
  await type("2026-02-01 14:45");
  await chooseDay("2026-02-01");
  await click("Minute 45");
  await escape(input());
  await act(async () => submit());
  expect(read().date).toBe(ORIGINAL);
  expect(submissions[0]?.date).toBe(ORIGINAL);
  expect(changes).not.toHaveBeenCalled();
  await type("2026-02-01 14:46");
  await confirm();
  expect(read().date?.toISOString()).toBe("2026-02-01T03:46:00.000Z");
  expect(read().date?.constructor).toBe(Date);
  expect(changes).toHaveBeenCalledOnce();
});
it("uses second write precision while retaining incoming milliseconds until a meaningful edit", async () => {
  await mount({ precision: "second" });
  expect(input().value).toBe("2026-02-01 14:45:12");
  await act(async () => submit());
  expect(submissions[0]?.date).toBe(ORIGINAL);
  await type("2026-02-01 14:45:13");
  await confirm();
  expect(read().date?.toISOString()).toBe("2026-02-01T03:45:13.000Z");
});
it("rejects a Date gap and constructs the first fold while keeping known later-fold instants intact", async () => {
  await mount();
  await type("2026-10-04 02:30");
  expect(read().date).toBe(ORIGINAL);
  await act(async () => submit());
  expect(submissions).toHaveLength(0);
  await type("2027-04-04 02:30");
  await confirm();
  expect(read().date?.toISOString()).toBe("2027-04-03T15:30:00.000Z");
  const later = new Date("2027-04-03T16:30:12.345Z");
  await act(async () => setDate(later));
  await type("2027-04-04 02:30");
  await confirm();
  await act(async () => submit());
  expect(submissions.at(-1)?.date).toBe(later);
});
it("keeps zone-free strings independent of inherited zone getters and accepts gap-looking local text", async () => {
  const getZone = vi.fn<() => string>(() => {
    throw new Error("String value read date.timeZone");
  });
  const inherited = {
    format: "yyyy-MM-dd",
    get timeZone() {
      return getZone();
    },
  };
  await mount({ kind: "string", inherited });
  await type("2026-10-04 02:30", "local");
  await confirm();
  await act(async () => submit());
  expect(getZone).not.toHaveBeenCalled();
  expect(submissions.at(-1)?.local).toBe("2026-10-04T02:30");
  await render({ kind: "string", zone: "Definitely/Invalid" });
  await act(async () => submit());
  expect(submissions.at(-1)?.local).toBe("2026-10-04T02:30");
});
it("leaves finer local strings fully visible and invalid without truncating", async () => {
  await mount({ kind: "string" });
  await act(async () => setLocal("2026-02-01T10:00:12"));
  expect(input("local").value).toBe("2026-02-01T10:00:12");
  await act(async () => submit());
  expect(submissions).toHaveLength(0);
  expect(read().local).toBe("2026-02-01T10:00:12");
});
it("keeps missing date/time units as draft and blocks stale submission until complete", async () => {
  await mount();
  await act(async () => setDate(null));
  await type("2026-02-01");
  expect(read().date).toBeNull();
  expect(input().value).toBe("2026-02-01");
  await act(async () => submit());
  expect(submissions).toHaveLength(0);
  await click("Hour 09");
  expect(read().date).toBeNull();
  await click("Minute 30");
  expect(read().date).toBeNull();
  await confirm();
  expect(read().date?.toISOString()).toBe("2026-01-31T22:30:00.000Z");
  await act(async () => setDate(null));
  await click("Open calendar");
  await click("Hour 10");
  await click("Minute 00");
  expect(read().date).toBeNull();
  await type("2026-02-01 10:00");
  await confirm();
  expect(read().date?.toISOString()).toBe("2026-01-31T23:00:00.000Z");
});
it("preserves displayed time when choosing another calendar day", async () => {
  await mount();
  await act(async () => input().focus());
  await chooseDay("2026-02-02");
  expect(read().date).toBe(ORIGINAL);
  expect(popup()).not.toBeNull();
  await confirm();
  expect(read().date?.toISOString()).toBe("2026-02-02T03:45:00.000Z");
  expect(popup()).toBeNull();
});
it("publishes complete bound-invalid values and validates full time inclusively", async () => {
  await mount({ kind: "string", min: "2026-02-01T09:30", max: "2026-02-01T17:00" });
  await type("2026-02-01 09:00", "local");
  await confirm();
  expect(read().local).toBe("2026-02-01T09:00");
  await act(async () => submit());
  expect(submissions).toHaveLength(0);
  await type("2026-02-01 09:30", "local");
  await confirm();
  await act(async () => submit());
  expect(submissions.at(-1)?.local).toBe("2026-02-01T09:30");
});
it("retains range positions and current siblings, clears to null endpoints and preserves outer absence", async () => {
  await mount({ kind: "string", range: true });
  await type("2026-02-01 12:00", "locals.from");
  await confirm();
  expect(read().locals).toStrictEqual({ from: "2026-02-01T12:00", to: "2026-02-01T11:00" });
  await act(async () => submit());
  expect(submissions).toHaveLength(0);
  await click("Clear dates");
  expect(read().locals).toStrictEqual({ from: null, to: null });
  await render({ absent: true });
  await act(async () => submit());
  expect(read()).not.toHaveProperty("absent");
});
it("targets the active range endpoint while preserving the other endpoint's instant", async () => {
  await mount({ range: true });
  const from = read().period.from;
  await act(async () => input("period.to").focus());
  await click("Hour 16");
  await confirm();
  expect(read().period.from).toBe(from);
  expect(read().period.to?.toISOString()).toBe("2026-02-01T05:45:00.000Z");
  await act(async () => input("period.from").focus());
  await click("Start date and time");
  await chooseDay("2026-02-02");
  await confirm();
  expect(read().period.from?.toISOString()).toBe("2026-02-02T03:45:00.000Z");
});
it("keeps compound focus internal, respects controlled authority and retains drafts through popup transitions", async () => {
  const requests = vi.fn<(open: boolean) => void>();
  await mount({ range: true, open: true, onOpenChange: requests });
  await act(async () => input("period.from").focus());
  await type("2026-02-01 14:", "period.from");
  await act(async () => input("period.to").focus());
  expect(blurs).not.toHaveBeenCalled();
  await escape(input("period.to"));
  expect(popup()).not.toBeNull();
  expect(requests).toHaveBeenCalledExactlyOnceWith(false);
  await render({ range: true, open: false, onOpenChange: requests });
  expect(input("period.from").value).toBe("2026-02-01 14:45");
});
it("preserves eligible drafts through workflow locks and retires them on semantic Reset", async () => {
  await mount();
  await type("2026-02-01 14:");
  live.locked = true;
  await render({ locked: true });
  expect(input().value).toBe("2026-02-01 14:");
  expect(popup()).toBeNull();
  live.locked = false;
  await render();
  await click("Reset");
  expect(input().value).toBe("2026-02-01 14:45");
  await act(async () => submit());
  expect(submissions).toHaveLength(1);
});
it("derives date/time range edits from the current native value after capture and rejects live locked clicks", async () => {
  await mount({
    range: true,
    capture: () => {
      if (read().period === DEFAULTS.period) {
        setPeriod({ from: ORIGINAL, to: new Date("2026-02-01T07:45:00Z") });
      }
    },
  });
  await act(async () => input("period.from").focus());
  await click("Hour 15");
  expect(read().period.from).toBe(ORIGINAL);
  await click("Open calendar");
  await click("Hour 15");
  await confirm();
  expect(read().period.to?.toISOString()).toBe("2026-02-01T07:45:00.000Z");
  expect(read().period.from?.toISOString()).toBe("2026-02-01T04:45:00.000Z");
  await render({
    range: true,
    capture: () => {
      live.locked = true;
    },
  });
  await act(async () => {
    button("Outside").focus();
    input("period.from").focus();
  });
  const before = read().period;
  await click("Hour 16");
  expect(read().period).toBe(before);
  await render({ range: true, locked: true });
  expect(popup()).toBeNull();
});

it("retains existing ordinary disabled remount semantics independently of workflow locking", async () => {
  await mount();
  await type("2026-02-01 14:");
  await render({ disabled: true });
  expect(input().value).toBe("2026-02-01 14:45");
  expect(popup()).toBeNull();
});

it("keeps a valid pending session when controlled dismissal is ignored, then commits only once", async () => {
  const requests = vi.fn<(open: boolean) => void>();
  await mount({ open: true, onOpenChange: requests });
  await type("2026-02-02 11:30");
  await escape(input());
  expect(input().value).toBe("2026-02-02 11:30");
  await act(async () => submit());
  expect(submissions).toHaveLength(0);
  expect(read().date).toBe(ORIGINAL);
  await confirm();
  const accepted = read().date;
  expect(accepted?.toISOString()).toBe("2026-02-02T00:30:00.000Z");
  expect(changes).toHaveBeenCalledOnce();
  expect(popup()).not.toBeNull();
  await confirm();
  expect(changes).toHaveBeenCalledOnce();
  expect(read().date).toBe(accepted);
  await act(async () => submit());
  expect(submissions.at(-1)?.date).toBe(accepted);
});
it("retires ignored Escape intent across a workflow mask before a later parent close", async () => {
  await mount({ open: true });
  await type("2026-02-02 11:30");
  await escape(input());
  expect(popup()).not.toBeNull();
  live.locked = true;
  await render({ open: true, locked: true });
  expect(input().value).toBe("2026-02-02 11:30");
  live.locked = false;
  await render({ open: true });
  await render({ open: false });
  expect(input().value).toBe("2026-02-02 11:30");
  expect(read().date).toBe(ORIGINAL);
  await act(async () => submit());
  expect(submissions).toHaveLength(0);
  await escape(input());
  expect(input().value).toBe("2026-02-01 14:45");
});
it("cancels closed-editor text through Escape without writing or reopening", async () => {
  await mount({ openOnFocus: false });
  await type("2026-02-02 11:30");
  expect(popup()).toBeNull();
  await act(async () => submit());
  expect(submissions).toHaveLength(0);
  await escape(input());
  expect(input().value).toBe("2026-02-01 14:45");
  expect(popup()).toBeNull();
  expect(changes).not.toHaveBeenCalled();
  await act(async () => submit());
  expect(submissions.at(-1)?.date).toBe(ORIGINAL);
});
it("preserves no-op finer Dates and initial outer absence on Confirm", async () => {
  await mount();
  await type("2026-02-01 14:45");
  await confirm();
  expect(read().date).toBe(ORIGINAL);
  expect(changes).not.toHaveBeenCalled();
  await render({ absent: true });
  await act(async () => input("absent.from").focus());
  await confirm();
  expect(read()).not.toHaveProperty("absent");
  expect(changes).not.toHaveBeenCalled();
});
it("confirms an unchanged cleared range without replacing its empty object", async () => {
  await mount({ range: true });
  await click("Clear dates");
  const empty = read().period;
  changes.mockClear();
  expect(empty).toStrictEqual({ from: null, to: null });
  expect(button("Confirm").disabled).toBe(false);
  await confirm();
  expect(read().period).toBe(empty);
  expect(changes).not.toHaveBeenCalled();
  expect(popup()).toBeNull();
});
it("requires both range endpoints and keeps typed clearing pending while explicit Clear stays immediate", async () => {
  await mount({ absent: true });
  await type("2026-02-02 11:30", "absent.from");
  expect(button("Confirm").disabled).toBe(true);
  await act(async () => submit());
  expect(submissions).toHaveLength(0);
  expect(read()).not.toHaveProperty("absent");
  await click("Clear dates");
  expect(read().absent).toStrictEqual({ from: null, to: null });
  await render();
  await type("");
  expect(read().date).toBe(ORIGINAL);
  await confirm();
  expect(read().date).toBeNull();
  await act(async () => setDate(ORIGINAL));
  await render({ allowClear: false });
  await type("");
  await click("Open calendar");
  expect(button("Confirm").disabled).toBe(true);
  await escape(input());
  expect(read().date).toBe(ORIGINAL);
});
it("retires pending edits before Reset and external replacement, including a Confirm capture write", async () => {
  await mount();
  await type("2026-02-02 11:30");
  await click("Reset");
  expect(input().value).toBe("2026-02-01 14:45");
  await type("2026-02-02 11:30");
  const replacement = new Date("2026-03-02T00:00:12.345Z");
  await act(async () => setDate(replacement));
  expect(popup()).toBeNull();
  await confirm();
  expect(read().date).toBe(replacement);
  expect(changes).toHaveBeenCalledExactlyOnceWith(replacement);
  await type("2026-04-02 11:30");
  await click("Open calendar");
  const captured = new Date("2026-05-02T00:00:12.345Z");
  await render({
    capture: () => {
      if (read().date !== captured) {
        setDate(captured);
      }
    },
  });
  await confirm();
  expect(read().date).toBe(captured);
  expect(changes).toHaveBeenCalledTimes(2);
  expect(changes).toHaveBeenLastCalledWith(captured);
  await act(async () => submit());
  expect(submissions.at(-1)?.date).toBe(captured);
});
it("keeps native Confirm activation separate from submission and rejects a late locked click", async () => {
  await mount();
  await type("2026-02-02 11:30");
  const target = button("Confirm");
  expect(target.type).toBe("button");
  await act(async () => {
    target.focus();
    expect(
      target.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      ),
    ).toBe(true);
    target.click();
  });
  expect(changes).toHaveBeenCalledOnce();
  expect(submissions).toHaveLength(0);
  await type("2026-03-02 11:30");
  await click("Open calendar");
  const previous = read().date;
  await render({
    capture: () => {
      live.locked = true;
    },
  });
  await confirm();
  expect(read().date).toBe(previous);
  expect(changes).toHaveBeenCalledOnce();
  await render({ locked: true });
  expect(popup()).toBeNull();
  expect(input().value).toBe("2026-03-02 11:30");
  live.locked = false;
  await render();
  await act(async () => submit());
  expect(submissions).toHaveLength(0);
  await confirm();
  expect(read().date?.toISOString()).toBe("2026-03-02T00:30:00.000Z");
  expect(changes).toHaveBeenCalledTimes(2);
});

it.each(["2026-02-02 11:30", "2026-02-02 11:"])(
  "blocks an in-flight native async submission after staging %s",
  async (pending) => {
    const gate = Promise.withResolvers<undefined>();
    const validator = vi.fn<() => Promise<undefined>>(() => gate.promise);
    await mount({ validateSubmit: validator });
    await act(async () => input().focus());
    expect(popup()).not.toBeNull();
    let submission: Promise<void> | undefined;
    await act(async () => {
      submission = submit();
      await vi.waitFor(() => expect(validator).toHaveBeenCalledOnce());
    });
    expect(validator).toHaveBeenCalledOnce();
    await type(pending);
    expect(inspect()).toMatchObject({ isValid: false, canSubmit: false });
    await act(async () => {
      gate.resolve(undefined);
      await submission;
    });
    expect(read().date).toBe(ORIGINAL);
    expect(submissions).toHaveLength(0);
    await escape(input());
    await act(async () => submit());
    expect(submissions.at(-1)?.date).toBe(ORIGINAL);
  },
);

it.each(["2026-02-02 11:30", "2026-02-02 11:"])(
  "keeps %s as a submit blocker after outside dismissal and recovers validity on Escape",
  async (pending) => {
    await mount();
    await type(pending);
    await act(async () => button("Outside").focus());
    expect(popup()).toBeNull();
    expect(read().date).toBe(ORIGINAL);
    expect(input().value).toBe(pending);
    expect(inspect()).toMatchObject({ isValid: false, canSubmit: false });
    await act(async () => submit());
    expect(submissions).toHaveLength(0);
    await escape(input());
    expect(input().value).toBe("2026-02-01 14:45");
    expect(inspect()).toMatchObject({ isValid: true, canSubmit: true });
    expect(input().getAttribute("aria-invalid")).not.toBe("true");
    expect(changes).not.toHaveBeenCalled();
  },
);
it("retains an ignored controlled blur blocker through a controlled close with its sync business error", async () => {
  const validateBlur = vi.fn<() => string>(() => "Business blur failure");
  await mount({ open: true, validateBlur });
  await type("2026-02-02 11:");
  await act(async () => button("Outside").focus());
  expect(popup()).not.toBeNull();
  expect(inspect()).toMatchObject({ isValid: false, canSubmit: false });
  // A second spelling changes the draft message while the earlier blur result still exists.
  await type("2026-02-02 11:30");
  await render({ open: false, validateBlur });
  expect(read().date).toBe(ORIGINAL);
  expect(inspect()).toMatchObject({
    isValid: false,
    date: { errorMap: { onBlur: "Business blur failure" } },
  });
  expect(submissions).toHaveLength(0);
});
it("preserves async business blur errors while an outside-dismissed edit stays pending", async () => {
  const gate = Promise.withResolvers<string>();
  const validateBlurAsync = vi.fn<() => Promise<string>>(() => gate.promise);
  await mount({ validateBlurAsync });
  await type("2026-02-02 11:30");
  await act(async () => button("Outside").focus());
  // The native form starts the async blur validator on a timer.
  await settle(() => expect(validateBlurAsync).toHaveBeenCalled());
  await act(async () => gate.resolve("Async business blur failure"));
  await settle(() =>
    expect(inspect()).toMatchObject({
      isValid: false,
      date: { errorMap: { onBlur: "Async business blur failure" } },
    }),
  );
  expect(read().date).toBe(ORIGINAL);
  expect(changes).not.toHaveBeenCalled();
});
const BOUND_CASES = [
  { kind: "date", bound: "min" },
  { kind: "date", bound: "max" },
  { kind: "string", bound: "min" },
  { kind: "string", bound: "max" },
] as const;
it.each(BOUND_CASES)(
  "revalidates stricter and relaxed same-day $kind $bound clocks without a write",
  async ({ kind, bound }) => {
    expect(BOUND_CASES).toHaveLength(4);
    const validateChange = vi.fn<() => undefined>(() => undefined);
    const loose = () => {
      if (kind === "date") {
        return new Date(bound === "min" ? "2026-02-01T03:00:00Z" : "2026-02-01T04:00:00Z");
      }
      return bound === "min" ? "2026-02-01T09:00" : "2026-02-01T11:00";
    };
    const strict = () => {
      if (kind === "date") {
        return new Date(bound === "min" ? "2026-02-01T04:00:00Z" : "2026-02-01T03:00:00Z");
      }
      return bound === "min" ? "2026-02-01T11:00" : "2026-02-01T09:00";
    };
    await mount({ kind, [bound]: loose(), validateChange });
    await act(async () => submit());
    expect(inspect()).toMatchObject({ isValid: true });
    await render({ kind, [bound]: strict(), validateChange });
    expect(inspect()).toMatchObject({ isValid: false, canSubmit: false });
    const strictCalls = validateChange.mock.calls.length;
    // Equal instants in fresh Date instances must not create a revalidation loop.
    await render({ kind, [bound]: strict(), validateChange });
    expect(validateChange).toHaveBeenCalledTimes(strictCalls);
    await render({ kind, [bound]: loose(), validateChange });
    expect(inspect()).toMatchObject({ isValid: true, canSubmit: true });
    expect(read().date).toBe(ORIGINAL);
    expect(read().local).toBe(DEFAULTS.local);
    expect(changes).not.toHaveBeenCalled();
    expect(submissions).toHaveLength(1);
  },
);

it.each(BOUND_CASES)(
  "recovers a submitted native $kind $bound error when its same-day clock is relaxed",
  async ({ kind, bound }) => {
    expect(BOUND_CASES).toHaveLength(4);
    let strict: Date | string;
    let loose: Date | string;
    if (kind === "date") {
      strict = new Date(bound === "min" ? "2026-02-01T04:00:00Z" : "2026-02-01T03:00:00Z");
      loose = new Date(bound === "min" ? "2026-02-01T03:00:00Z" : "2026-02-01T04:00:00Z");
    } else {
      strict = bound === "min" ? "2026-02-01T11:00" : "2026-02-01T09:00";
      loose = bound === "min" ? "2026-02-01T09:00" : "2026-02-01T11:00";
    }
    await mount({ kind, [bound]: strict });
    await act(async () => submit());
    expect(inspect()).toMatchObject({ isValid: false, canSubmit: false });
    expect(submissions).toHaveLength(0);
    await render({ kind, [bound]: loose });
    expect(inspect()).toMatchObject({ isValid: true, canSubmit: true });
    expect(read().date).toBe(ORIGINAL);
    expect(read().local).toBe(DEFAULTS.local);
    expect(changes).not.toHaveBeenCalled();
  },
);
it("keeps an already settled async business error when Escape cancels a later pending edit", async () => {
  const validateBlurAsync = vi.fn<() => Promise<string>>(
    async () => "Existing async business failure",
  );
  await mount({ validateBlurAsync });
  await act(async () => {
    input().focus();
    button("Outside").focus();
  });
  await settle(() =>
    expect(inspect()).toMatchObject({
      date: { errorMap: { onBlur: "Existing async business failure" } },
    }),
  );
  await type("2026-02-02 11:30");
  await escape(input());
  expect(inspect()).toMatchObject({
    isValid: false,
    canSubmit: false,
    date: { errorMap: { onBlur: "Existing async business failure" } },
  });
  expect(validateBlurAsync).toHaveBeenCalledOnce();
  expect(read().date).toBe(ORIGINAL);
  expect(changes).not.toHaveBeenCalled();
});

it("cancels a pending edit after bound revalidation without leaving another native draft slot", async () => {
  await mount({ kind: "string", min: "2026-02-01T09:00" });
  await type("2026-02-02 11:30", "local");
  await render({ kind: "string", min: "2026-02-01T09:30" });
  expect(inspect()).toMatchObject({ isValid: false, canSubmit: false });
  await escape(input("local"));
  expect(inspect()).toMatchObject({ isValid: true, canSubmit: true });
  expect(read().local).toBe(DEFAULTS.local);
  expect(changes).not.toHaveBeenCalled();
});

it.each(["2026-02-02 11:30", "2026-02-02 11:"])(
  "keeps pending invalidity through ignored outside dismissal and a later controlled close: %s",
  async (pending) => {
    await mount({ open: true });
    await type(pending);
    await act(async () => button("Outside").focus());
    expect(popup()).not.toBeNull();
    expect(inspect()).toMatchObject({ isValid: false, canSubmit: false });
    expect(read().date).toBe(ORIGINAL);
    await render({ open: false });
    expect(inspect()).toMatchObject({ isValid: false, canSubmit: false });
    await escape(input());
    expect(inspect()).toMatchObject({ isValid: true, canSubmit: true });
  },
);

it.each(["2026-02-02 11:30", "2026-02-02 11:"])(
  "preserves an in-flight pending submit blocker through same-day bound revalidation: %s",
  async (pending) => {
    const gate = Promise.withResolvers<undefined>();
    const validateSubmit = vi.fn<() => Promise<undefined>>(() => gate.promise);
    await mount({ validateSubmit, open: true });
    let submission: Promise<void> | undefined;
    await act(async () => {
      submission = submit();
    });
    // The submit's async validator holds the attempt pending.
    await settle(() => expect(validateSubmit).toHaveBeenCalled());
    await type(pending);
    await render({ validateSubmit, open: true, min: new Date("2026-02-01T00:00:00Z") });
    await act(async () => button("Outside").focus());
    expect(popup()).not.toBeNull();
    expect(inspect()).toMatchObject({ isValid: false, canSubmit: false });
    await act(async () => {
      gate.resolve(undefined);
      await submission;
    });
    expect(submissions).toHaveLength(0);
    expect(read().date).toBe(ORIGINAL);
    await render({ validateSubmit, open: false, min: new Date("2026-02-01T00:00:00Z") });
    expect(inspect()).toMatchObject({ isValid: false, canSubmit: false });
    await escape(input());
    expect(inspect()).toMatchObject({ isValid: true, canSubmit: true });
  },
);
