// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { act, useEffect } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";
import type {
  DateInputSlot,
  DateCalendarSlot,
  TenonDateRange,
} from "../../types/tenon-form-date.types.ts";
import { TenonFormConfigProvider } from "../tenon-form-config-provider/tenon-form-config-provider.tsx";

type Model = {
  when: Date | null;
  day: string | null;
  period: TenonDateRange<Date>;
  days: TenonDateRange<string>;
  optional?: Date | null;
  required: Date;
  other: string;
};
const ORIGINAL = new Date("2026-02-01T13:45:12.345Z");
const DEFAULTS: Model = {
  when: ORIGINAL,
  day: "2026-02-01",
  period: { from: ORIGINAL, to: new Date("2026-02-20T13:45:00Z") },
  days: { from: "2026-02-01", to: "2026-02-20" },
  required: ORIGINAL,
  other: "original",
};
const i18n = createI18n();
const submissions: Model[] = [];
const changes: unknown[] = [];
const asyncCalls = vi.fn<() => void>();
let root: ReturnType<typeof createRoot> | undefined;
let read: () => Model;
let directSubmit: () => Promise<void>;
let reset: () => void;
let setWhen: (value: Date | null) => void;
let setDay: (value: string | null) => void;
let setOther: (value: string) => void;
let setDays: (value: Model["days"]) => void;
let readValidity: () => boolean;
let receivedReadOnly: unknown;
type HarnessProps = {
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
    read = () => form.state.values;
    readValidity = () => form.state.isValid;
    directSubmit = () => form.handleSubmit();
    reset = () => form.reset();
    setWhen = (value) => form.setFieldValue("when", value);
    setDay = (value) => form.setFieldValue("day", value);
    setOther = (value) => form.setFieldValue("other", value);
    setDays = (value) => form.setFieldValue("days", value);
  }, [form]);
  return (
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
                  receivedReadOnly = value;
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
  );
}

// Mount with real translations and public React roots; visual acceptance belongs to Ego.
async function mount(props: HarnessProps = {}) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true;
    },
  }));
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await render(props);
}
async function render(props: HarnessProps) {
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <Harness {...props} />
      </I18nextProvider>,
    ),
  );
}
function input(name: string) {
  const element = document.querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Missing input ${name}`);
  }
  return element;
}
async function type(name: string, value: string) {
  const element = input(name);
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  if (!descriptor?.set) {
    throw new Error("Native setter missing");
  }
  await act(async () => {
    element.focus();
    descriptor.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function blur(name: string) {
  await act(async () => input(name).dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
}
async function click(element: Element | null) {
  if (!(element instanceof HTMLElement)) {
    throw new Error("Missing click target");
  }
  await act(async () => element.click());
}
function calendarButton() {
  return (
    input("when")
      .closest("[data-slot=input-group]")
      ?.querySelector("button[aria-label='Open calendar']") ?? null
  );
}
function dayButton(key: string) {
  return document.querySelector(`td[data-day="${key}"] button`);
}
function deferred() {
  let finish: () => void = () => {
    throw new Error("Promise not initialized");
  };
  const promise = new Promise<void>((resolve) => {
    finish = resolve;
  });
  return { promise, finish };
}
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  submissions.length = 0;
  changes.length = 0;
  asyncCalls.mockClear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("stacks a range at its measured compound minimum and preserves its fields when it fits again", async () => {
  let width = 400;
  // jsdom supplies measured compound geometry; native CSS is verified separately in Ego.
  const getStyles = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudoElement) => {
    const styles = getStyles(element, pseudoElement);
    if (element.matches(".tenon-date-input[data-date-range]")) {
      Object.defineProperty(styles, "minWidth", { value: "min(329.79px, 100%)" });
    }
    return styles;
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    return new DOMRect(0, 0, this.matches(".tenon-form-label-tail") ? 0 : width, 40);
  });
  await mount({ allowOpenRange: true, openOnFocus: false });
  const from = input("days.from");
  const row = from.closest("[data-form-field]");
  expect(row?.getAttribute("data-form-effective-layout")).toBe("stacked");
  expect(
    input("day").closest("[data-form-field]")?.getAttribute("data-form-effective-layout"),
  ).toBe("horizontal");
  await act(async () => from.focus());
  await act(async () => {
    width = 600;
    window.dispatchEvent(new Event("resize"));
  });
  expect(row?.getAttribute("data-form-effective-layout")).toBe("horizontal");
  expect(input("days.from")).toBe(from);
  expect(document.activeElement).toBe(from);
  expect(read().days).toStrictEqual(DEFAULTS.days);
});

it("renders initial native timestamps and declared absence without model writes", async () => {
  await mount();
  expect(read().when).toBe(ORIGINAL);
  expect(+ORIGINAL).toBe(+new Date("2026-02-01T13:45:12.345Z"));
  expect(input("when").value).toBe("2026-02-01");
  expect(input("when").placeholder).toBe("yyyy-mm-dd");
  expect(input("optional").value).toBe("");
  expect(Object.hasOwn(read(), "optional")).toBe(false);
  expect(changes).toHaveLength(0);
});
it("publishes complete unpadded text immediately and normalizes on blur", async () => {
  await mount({ format: "dd/MM/yyyy", timeZone: "Australia/Sydney" });
  await type("when", "1/2/2026");
  expect(read().when?.toISOString()).toBe("2026-01-31T13:00:00.000Z");
  expect(input("when").value).toBe("1/2/2026");
  await blur("when");
  expect(input("when").value).toBe("01/02/2026");
  expect(changes).toHaveLength(1);
});
it.each(["2026-02-31", "2026-02-", "202-02-01", ""])(
  "blocks stale native/DOM submits for invalid text %s",
  async (value) => {
    await mount({ allowClear: false });
    await type("when", value);
    expect(read().when).toBe(ORIGINAL);
    await act(async () => directSubmit());
    expect(submissions).toHaveLength(0);
    expect(readValidity()).toBe(false);
    await act(async () =>
      document
        .querySelector("form")
        ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    expect(submissions).toHaveLength(0);
    expect(document.body.textContent).toContain("Persistent business description");
    expect(document.body.textContent).toContain("Enter a complete date");
  },
);
it("preserves business schemas, listeners and async callbacks on valid native submissions", async () => {
  await mount();
  await type("when", "2026-02-02");
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(1);
  expect(asyncCalls).toHaveBeenCalledTimes(1);
  expect(changes).toHaveLength(1);
});
it("repairs invalid drafts without switching model kinds", async () => {
  await mount();
  await type("when", "bad");
  await type("when", "2026-02-02");
  await type("day", "0099-01-01");
  expect(read().when?.constructor).toBe(Date);
  expect(read().day).toBe("0099-01-01");
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(1);
});
it("clears exactly to approved nullable shapes while nonnullable deletion stays local", async () => {
  await mount();
  await type("when", "");
  await type("days.from", "");
  await type("days.to", "");
  expect(read().when).toBeNull();
  expect(read().days).toStrictEqual({ from: null, to: null });
  await type("required", "");
  expect(read().required).toBe(ORIGINAL);
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(0);
});
it("discards an erased draft over an already empty value without allowClear", async () => {
  await mount({ allowClear: false });
  await act(async () => setWhen(null));
  await type("when", "2");
  await type("when", "");
  expect(document.body.textContent).not.toContain("Enter a complete date");
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(1);
  expect(read().when).toBeNull();
});
it.each(["Asia/Singapore", "Asia/Shanghai", "America/New_York"])(
  "rejects historical unsafe Date edits in %s and recovers",
  async (timeZone) => {
    await mount({ timeZone });
    await type("when", "0099-01-01");
    expect(read().when).toBe(ORIGINAL);
    await act(async () => directSubmit());
    expect(submissions).toHaveLength(0);
    expect(document.body.textContent).toContain("cannot be safely written");
    await type("when", "2026-02-01");
    await act(async () => directSubmit());
    expect(submissions).toHaveLength(1);
  },
);
it("retains string skipped days while rejecting Date rollovers", async () => {
  await mount({ timeZone: "Pacific/Apia" });
  await type("day", "2011-12-30");
  await type("when", "2011-12-30");
  expect(read().day).toBe("2011-12-30");
  expect(read().when).toBe(ORIGINAL);
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(0);
});
it("retires equal-value reset/external hydration but preserves own echoes and unrelated fields", async () => {
  await mount();
  await type("when", "bad");
  await act(async () => setOther("new"));
  expect(input("when").value).toBe("bad");
  await act(async () => reset());
  expect(input("when").value).toBe("2026-02-01");
  await type("when", "2026-2-2");
  expect(input("when").value).toBe("2026-2-2");
  await act(async () => setWhen(new Date("2026-03-01T16:20:00Z")));
  expect(input("when").value).toBe("2026-03-01");
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(1);
});

it("accepts either open date bound only when the range opts in", async () => {
  await mount({ allowOpenRange: true });
  await type("days.to", "");
  await act(async () => directSubmit());
  expect(submissions.at(-1)?.days).toStrictEqual({ from: "2026-02-01", to: null });
  await type("days.to", "2026-02-20");
  await type("days.from", "");
  await act(async () => directSubmit());
  expect(submissions.at(-1)?.days).toStrictEqual({ from: null, to: "2026-02-20" });
  await type("days.from", "2026-02-25");
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(2);
  await type("days.from", "2026-02-01");
  await type("days.to", "2026-02-");
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(2);
  await type("days.to", "2026-02-20");
  await type("days.from", "");
  await render({});
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(2);
  expect(document.body.textContent).toContain(i18n.t("form.date.incomplete"));
});

it("keeps open-bound range draft guards and retires drafts on semantic equal-value Reset", async () => {
  await mount({ allowOpenRange: true });
  await type("days.to", "");
  await type("days.from", "2026-02-");
  await click(document.querySelector('button[type="submit"]'));
  expect(submissions).toHaveLength(0);
  expect(input("days.from").value).toBe("2026-02-");
  const model = read().days;
  const form = document.querySelector("form");
  if (!form) {
    throw new Error("Missing semantic form");
  }
  await act(async () =>
    form.dispatchEvent(new Event("reset", { bubbles: true, cancelable: true })),
  );
  expect(input("days.from").value).toBe("2026-02-01");
  expect(input("days.to").value).toBe("2026-02-20");
  expect(model).toStrictEqual({ from: "2026-02-01", to: null });
  await type("days.from", "2026-02-");
  await act(async () =>
    form.dispatchEvent(new Event("reset", { bubbles: true, cancelable: true })),
  );
  expect(input("days.from").value).toBe("2026-02-01");
  await click(document.querySelector('button[type="submit"]'));
  await vi.waitFor(() => expect(submissions).toHaveLength(1));
});

it("still validates the populated open endpoint against inclusive bounds", async () => {
  await mount({ allowOpenRange: true, minDate: "2026-01-01", maxDate: "2026-03-01" });
  await type("days.to", "");
  await type("days.from", "2026-03-02");
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(0);
  expect(input("days.from").getAttribute("aria-invalid")).toBe("true");
  await type("days.from", "2026-03-01");
  await act(async () => directSubmit());
  expect(submissions.at(-1)?.days).toStrictEqual({ from: "2026-03-01", to: null });
});

it("keeps an open range's untouched native Date and the other endpoint's unfinished text", async () => {
  await mount({ allowOpenRange: true });
  await type("period.to", "");
  await act(async () => directSubmit());
  expect(submissions.at(-1)?.period).toStrictEqual({ from: ORIGINAL, to: null });
  expect(read().period.from).toBe(ORIGINAL);
  await type("days.to", "2026-02-");
  await type("days.from", "2026-02-10");
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(1);
  expect(input("days.to").value).toBe("2026-02-");
});

it("open-range edits use the current opposite endpoint after a real input capture write", async () => {
  await mount({ allowOpenRange: true });
  const form = document.querySelector("form");
  if (!form) {
    throw new Error("Missing semantic form");
  }
  form.addEventListener("input", () => setDays({ from: null, to: "2026-03-01" }), {
    capture: true,
    once: true,
  });
  await type("days.from", "2026-02-10");
  expect(read().days).toStrictEqual({ from: "2026-02-10", to: "2026-03-01" });
  await act(async () => directSubmit());
  expect(submissions.at(-1)?.days).toStrictEqual(read().days);
});
it("format/zone changes retire text and preserve the raw model", async () => {
  await mount();
  await type("when", "bad");
  await render({ format: "dd/MM/yyyy", timeZone: "Pacific/Kiritimati" });
  expect(input("when").value).toBe("02/02/2026");
  expect(read().when).toBe(ORIGINAL);
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(1);
});
it("readOnly/hidden transitions retire parse errors and custom readOnly receives raw values", async () => {
  await mount();
  await type("when", "bad");
  await render({ readOnly: true, customReadOnly: true });
  expect(receivedReadOnly).toBe(ORIGINAL);
  expect(document.body.textContent).toContain("raw renderer");
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(1);
  await render({});
  await type("when", "bad");
  await render({ hidden: true });
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(2);
});
it("preserves malformed external models, blocks them and supports repair", async () => {
  await mount();
  await act(async () => {
    setWhen(new Date(NaN));
    setDay("malformed");
  });
  expect(input("when").value).toBe("Invalid Date");
  expect(input("day").value).toBe("malformed");
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(0);
  await type("when", "2026-02-01");
  await type("day", "2026-02-02");
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(1);
});
it("keeps reversed typed range endpoints raw and resolves without swapping", async () => {
  await mount();
  await type("days.from", "2026-02-25");
  await type("days.to", "2026-02-02");
  await blur("days.to");
  expect(read().days).toStrictEqual({ from: "2026-02-25", to: "2026-02-02" });
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(0);
  expect(document.body.textContent).toContain("End date must be on or after");
  await type("days.to", "2026-02-26");
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(1);
});
it("does not lose another endpoint's unsupported or out-of-bounds draft", async () => {
  await mount({ timeZone: "America/New_York" });
  await type("period.from", "0099-01-01");
  await type("period.to", "2026-02-20");
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(0);
  expect(input("period.from").value).toBe("0099-01-01");
});
it("bounds changes revalidate without changing the current model and null removes the bound", async () => {
  await mount();
  await render({ minDate: "2026-02-02" });
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(0);
  expect(read().when).toBe(ORIGINAL);
  await render({ minDate: null });
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(1);
});
it("invalid config fails closed and recovers on a supported format", async () => {
  await mount({ format: "dd/MM/yy" });
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(0);
  await render({});
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(1);
});
it("rechecks a draft introduced during field async validation", async () => {
  const pending = deferred();
  let started = false;
  await mount({
    fieldAsync: async () => {
      started = true;
      await pending.promise;
    },
  });
  let submission: Promise<void> | undefined;
  await act(async () => {
    submission = directSubmit();
  });
  // The native form starts async validators on a timer.
  await vi.waitFor(() => expect(started).toBe(true));
  await type("when", "bad");
  await act(async () => {
    pending.finish();
    await submission;
  });
  expect(submissions).toHaveLength(0);
});
it("rechecks the current model after field async validation", async () => {
  const pending = deferred();
  let started = false;
  await mount({
    fieldAsync: async () => {
      started = true;
      await pending.promise;
    },
  });
  let submission: Promise<void> | undefined;
  await act(async () => {
    submission = directSubmit();
  });
  await vi.waitFor(() => expect(started).toBe(true));
  await act(async () => setWhen(new Date(NaN)));
  await act(async () => {
    pending.finish();
    await submission;
  });
  expect(submissions).toHaveLength(0);
});
it("new native draft error blocks a pending form-level async success", async () => {
  const pending = deferred();
  const reached = deferred();
  await mount({
    formAsync: async () => {
      reached.finish();
      await pending.promise;
    },
  });
  let submission: Promise<void> | undefined;
  await act(async () => {
    submission = directSubmit();
    await reached.promise;
  });
  await type("when", "bad");
  await act(async () => {
    pending.finish();
    await submission;
  });
  expect(submissions).toHaveLength(0);
});
it("calendar picks real days, first range click publishes partial and second sorts/same-day completes", async () => {
  await mount();
  await click(calendarButton());
  await click(dayButton("2026-02-03"));
  expect(read().when?.toISOString()).toBe("2026-02-03T00:00:00.000Z");
  const button =
    input("days.from")
      .closest("[data-slot=input-group]")
      ?.querySelector("button[aria-label='Open calendar']") ?? null;
  await click(button);
  await click(dayButton("2026-02-10"));
  expect(read().days).toStrictEqual({ from: "2026-02-10", to: null });
  await click(dayButton("2026-02-05"));
  expect(read().days).toStrictEqual({ from: "2026-02-05", to: "2026-02-10" });
  await click(button);
  await click(dayButton("2026-02-05"));
  await click(dayButton("2026-02-05"));
  expect(read().days).toStrictEqual({ from: "2026-02-05", to: "2026-02-05" });
});
it("equal-value reset closes a popup and preserves the initial timestamp", async () => {
  await mount();
  await click(calendarButton());
  expect(document.querySelector("[data-slot=calendar]")).not.toBeNull();
  await act(async () => reset());
  expect(document.querySelector("[data-slot=calendar]")).toBeNull();
  expect(read().when).toBe(ORIGINAL);
});
it("Alt+Down opens and calendar Enter never submits the surrounding form", async () => {
  await mount();
  await act(async () =>
    input("when").dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        altKey: true,
        bubbles: true,
        cancelable: true,
      }),
    ),
  );
  expect(document.querySelector("[data-slot=calendar]")).not.toBeNull();
  const day = dayButton("2026-02-03");
  expect(day?.getAttribute("type")).toBe("button");
  const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  await act(async () => day?.dispatchEvent(event));
  expect(event.defaultPrevented).toBe(true);
  expect(submissions).toHaveLength(0);
  expect(read().when?.toISOString()).toBe("2026-02-03T00:00:00.000Z");
});
it.each(["when", "days.to"])("Escape restores the opening input %s", async (name) => {
  await mount();
  const opener = input(name);
  await act(async () => {
    opener.focus();
    opener.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        altKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  const day = dayButton("2026-02-01");
  expect(day).toBeInstanceOf(HTMLButtonElement);
  await act(async () => {
    if (day instanceof HTMLButtonElement) {
      day.focus();
      day.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    }
  });
  expect(document.querySelector("[data-slot=calendar]")).toBeNull();
  expect(document.activeElement).toBe(opener);
  expect(read().when).toBe(ORIGINAL);
});
it("keeps a focused second-month day when the range narrows to one month", async () => {
  await mount();
  const button = input("days.from")
    .closest("[data-slot=input-group]")
    ?.querySelector("button[aria-label='Open calendar']");
  await click(button ?? null);
  await act(async () => {
    const popup = document
      .querySelector("[data-slot=calendar]")
      ?.closest("[data-slot=popover-content]");
    if (popup instanceof HTMLElement) {
      popup.style.setProperty("--available-width", "1400px");
    }
    window.dispatchEvent(new Event("resize"));
  });
  const day = dayButton("2026-03-15");
  expect(day).toBeInstanceOf(HTMLButtonElement);
  await act(async () => {
    if (day instanceof HTMLButtonElement) {
      day.focus();
    }
  });
  await render({});
  expect(dayButton("2026-03-15")).toBe(day);
  expect(document.activeElement).toBe(day);
  vi.stubGlobal("innerWidth", 320);
  await act(async () => window.dispatchEvent(new Event("resize")));
  expect(document.querySelectorAll("[data-slot=calendar] table")).toHaveLength(1);
  expect(document.activeElement).toBe(dayButton("2026-03-15"));
  expect(read().days).toStrictEqual(DEFAULTS.days);
});
it("explicit placeholder overrides the readable format hint", async () => {
  await mount({ placeholder: "Business day" });
  expect(input("when").placeholder).toBe("Business day");
});

it("semantic submit prioritizes a range draft over another invalid field", async () => {
  await mount({ minDate: "2026-02-02" });
  await type("days.to", "unfinished");
  await act(async () =>
    document
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  expect(document.activeElement).toBe(input("days.from"));
  expect(submissions).toHaveLength(0);
});

it("merges Provider/Form/field date leaves independently", async () => {
  await mount({ format: null, timeZone: null });
  expect(input("when").value).toBe("02/02/2026");
  expect(input("day").value).toBe("01/02/2026");
  await render({ format: "yyyy-MM-dd", timeZone: null, fieldFormat: "d MMM yyyy" });
  expect(input("when").value).toBe("2 Feb 2026");
  expect(input("day").value).toBe("2026-02-01");
  expect(read().when).toBe(ORIGINAL);
});
it.each([
  { timeZone: "Definitely/Invalid" },
  { minDate: "2026-1-1" },
  { minDate: "2026-03-01", maxDate: "2026-02-01" },
])("fails closed for invalid config %j and recovers", async (props) => {
  await mount(props);
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(0);
  expect(read().when).toBe(ORIGINAL);
  await render({});
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(1);
});
it("hidden and read-only malformed data still block native submission", async () => {
  await mount();
  await act(async () => setWhen(new Date(NaN)));
  await render({ hidden: true });
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(0);
  await render({ readOnly: true });
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(0);
  expect(document.body.textContent).toContain("Enter a complete date");
});
it.each(["0001-01-01", "0099-01-01", "9999-12-01"])(
  "renders the full-domain string calendar %s",
  async (key) => {
    await mount();
    await act(async () => setDay(key));
    const button =
      input("day")
        .closest("[data-slot=input-group]")
        ?.querySelector("button[aria-label='Open calendar']") ?? null;
    await click(button);
    expect(dayButton(key)).not.toBeNull();
    expect(read().day).toBe(key);
  },
);

it("keeps owned input/calendar props authoritative for untyped runtime objects", async () => {
  const onInput = vi.fn<() => void>();
  const onDayClick = vi.fn<() => void>();
  const inputSlot = { title: "Native input title" };
  const calendarSlot = { className: "consumer-calendar" };
  Reflect.set(inputSlot, "value", "overridden");
  Reflect.set(inputSlot, "defaultValue", "overridden");
  Reflect.set(inputSlot, "onInput", onInput);
  Reflect.set(calendarSlot, "hidden", true);
  Reflect.set(calendarSlot, "numberOfMonths", 7);
  Reflect.set(calendarSlot, "onDayClick", onDayClick);
  await mount({ inputSlot, calendarSlot });
  expect(input("when").value).toBe("2026-02-01");
  expect(input("when").title).toBe("Native input title");
  await type("when", "2026-02-02");
  expect(onInput).not.toHaveBeenCalled();
  expect(document.querySelectorAll("[data-slot=calendar] table")).toHaveLength(1);
  await click(dayButton("2026-02-03"));
  expect(onDayClick).not.toHaveBeenCalled();
  expect(read().when?.toISOString()).toBe("2026-02-03T00:00:00.000Z");
});

// These sync-only callers distinguish the generated async guard from explicit native asyncAlways precedence.
let submitBusiness: () => Promise<void>;
let syncBusinessCalls = 0;
let businessSubmissions = 0;
function SyncBusinessHarness({
  isRange,
  explicitAsync = false,
  schema = false,
}: {
  isRange: boolean;
  explicitAsync?: boolean;
  schema?: boolean;
}) {
  const defaults: { when: Date; period: TenonDateRange<Date> } = {
    when: new Date("2026-02-01T00:00:00Z"),
    period: { from: new Date("2026-02-01T00:00:00Z"), to: new Date("2026-02-02T00:00:00Z") },
  };
  const form = useForm({
    defaultValues: defaults,
    onSubmit: () => {
      businessSubmissions += 1;
    },
  });
  const { TenonFormDatePicker, TenonFormDateRangePicker } = useTenonFormFields(form);
  useEffect(() => {
    submitBusiness = () => form.handleSubmit();
  }, [form]);
  const reject = () => {
    syncBusinessCalls += 1;
    return "Business rule rejected";
  };
  return (
    <TenonForm form={form} date={{ timeZone: "UTC", format: "yyyy-MM-dd" }}>
      {isRange && (
        <TenonFormDateRangePicker
          name="period"
          label="Business range"
          asyncAlways
          validators={{
            onSubmit: reject,
            onSubmitAsync: explicitAsync ? async () => undefined : undefined,
          }}
        />
      )}
      {!isRange && schema && (
        <TenonFormDatePicker
          name="when"
          label="Business date"
          asyncAlways
          validators={{ onSubmit: z.date().refine(() => false, "Business rule rejected") }}
        />
      )}
      {!isRange && !schema && (
        <TenonFormDatePicker
          name="when"
          label="Business date"
          asyncAlways
          validators={{
            onSubmit: reject,
            onSubmitAsync: explicitAsync ? async () => undefined : undefined,
          }}
        />
      )}
      <button type="submit">Business submit</button>
    </TenonForm>
  );
}
it.each([
  { isRange: false, semantic: false },
  { isRange: false, semantic: true },
  { isRange: true, semantic: false },
  { isRange: true, semantic: true },
])(
  "retains a sync-only business rejection through generated async guard: $isRange / $semantic",
  async ({ isRange, semantic }) => {
    syncBusinessCalls = 0;
    businessSubmissions = 0;
    await mountBusiness(<SyncBusinessHarness isRange={isRange} />);
    await act(async () => {
      if (semantic) {
        document.querySelector("form")?.requestSubmit();
      } else {
        await submitBusiness();
      }
    });
    await act(async () => {
      await vi.waitFor(() => expect(document.body.textContent).toContain("Business rule rejected"));
    });
    expect(businessSubmissions).toBe(0);
    expect(syncBusinessCalls).toBe(1);
  },
);
it("retains sync Standard Schema rejection and leaves explicit asyncAlways success precedence native", async () => {
  businessSubmissions = 0;
  await mountBusiness(<SyncBusinessHarness isRange={false} schema />);
  await act(async () => submitBusiness());
  expect(businessSubmissions).toBe(0);
  expect(document.body.textContent).toContain("Check this field");
  await mountBusiness(<SyncBusinessHarness isRange={false} explicitAsync />);
  await act(async () => submitBusiness());
  expect(businessSubmissions).toBe(1);
});
async function mountBusiness(element: ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>));
}

// A pointer click focuses/places the caret before click; jsdom needs that native step explicitly.
async function clickTextInput(name: string) {
  const element = input(name);
  await act(async () => {
    element.dispatchEvent(new Event("pointerdown", { bubbles: true, cancelable: true }));
    element.focus();
    element.setSelectionRange(5, 5);
    element.click();
  });
}

it.each(["when", "days.from", "days.to"])(
  "input click opens the calendar and preserves editing focus/caret for %s",
  async (name) => {
    await mount();
    const opener = input(name);
    await clickTextInput(name);
    expect(document.querySelector("[data-slot=calendar]")).not.toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(opener.selectionStart).toBe(5);
    expect(opener.selectionEnd).toBe(5);
    expect(read()).toStrictEqual(DEFAULTS);
    await type(name, "2026-2-2");
    expect(document.activeElement).toBe(opener);
    expect(opener.value).toBe("2026-2-2");
    expect(document.querySelector("[data-slot=calendar]")).not.toBeNull();
    await clickTextInput(name);
    expect(document.activeElement).toBe(opener);
    expect(opener.selectionStart).toBe(5);
    expect(document.querySelector("[data-slot=calendar]")).not.toBeNull();
    await act(async () =>
      opener.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      ),
    );
    expect(document.querySelector("[data-slot=calendar]")).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(opener.value).toBe("2026-2-2");
  },
);

it.each(["when", "days.from", "days.to"])(
  "plain Tab focus opens %s while retaining editing focus",
  async (name) => {
    await mount();
    await act(async () => {
      input("other").dispatchEvent(
        new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }),
      );
      input(name).focus();
    });
    expect(document.activeElement).toBe(input(name));
    expect(document.querySelector("[data-slot=calendar]")).not.toBeNull();
  },
);

it.each(["when", "days.from", "days.to"])(
  "preserves the permitted click callback and cancellation for %s",
  async (name) => {
    const onClick = vi.fn<NonNullable<DateInputSlot["onClick"]>>((event) => event.preventDefault());
    let props: HarnessProps = { openOnFocus: false, inputSlot: { onClick } };
    if (name === "days.from") {
      props = { openOnFocus: false, fromInputSlot: { onClick } };
    } else if (name === "days.to") {
      props = { openOnFocus: false, toInputSlot: { onClick } };
    }
    await mount(props);
    await clickTextInput(name);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-slot=calendar]")).toBeNull();
    expect(document.activeElement).toBe(input(name));
  },
);

it("preserves a permitted click callback while opening normally", async () => {
  const onClick = vi.fn<NonNullable<DateInputSlot["onClick"]>>();
  await mount({ inputSlot: { onClick } });
  await clickTextInput("when");
  expect(onClick).toHaveBeenCalledTimes(1);
  expect(document.querySelector("[data-slot=calendar]")).not.toBeNull();
  expect(document.activeElement).toBe(input("when"));
});

it("Alt+Down enters calendar navigation after opening for text editing", async () => {
  await mount();
  await clickTextInput("when");
  await act(async () =>
    input("when").dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        altKey: true,
        bubbles: true,
        cancelable: true,
      }),
    ),
  );
  expect(document.activeElement?.closest("[data-slot=calendar]")).not.toBeNull();
  expect(read().when).toBe(ORIGINAL);
});

it("icon opening retains calendar navigation focus", async () => {
  await mount();
  await click(calendarButton());
  expect(document.activeElement?.closest("[data-slot=calendar]")).not.toBeNull();
});

it("outside interaction closes a text-opened calendar and retains its focus", async () => {
  await mount();
  await clickTextInput("when");
  expect(document.querySelector("[data-slot=calendar]")).not.toBeNull();
  await act(async () => {
    input("other").dispatchEvent(new Event("pointerdown", { bubbles: true, cancelable: true }));
    input("other").focus();
    input("other").click();
  });
  expect(document.querySelector("[data-slot=calendar]")).toBeNull();
  expect(document.activeElement).toBe(input("other"));
});

it.each(["when", "days.to"])(
  "focus-only departure closes the text-opened calendar from %s",
  async (name) => {
    await mount();
    await clickTextInput(name);
    await act(async () => input("other").focus());
    expect(document.querySelector("[data-slot=calendar]") !== null).toBe(false);
    expect(document.activeElement).toBe(input("other"));
  },
);

it("keeps internal input, action and calendar focus transitions open", async () => {
  await mount();
  await clickTextInput("days.from");
  await act(async () => input("days.to").focus());
  const clear = input("days.from")
    .closest("[data-slot=input-group]")
    ?.querySelector("button[aria-label='Clear dates']");
  if (!(clear instanceof HTMLButtonElement)) {
    throw new Error("Missing range clear action");
  }
  await act(async () => clear.focus());
  expect(document.querySelector("[data-slot=calendar]")).not.toBeNull();
  await act(async () => input("days.to").focus());
  const day = dayButton("2026-02-03");
  if (!(day instanceof HTMLButtonElement)) {
    throw new Error("Missing calendar day");
  }
  await act(async () => day.focus());
  await act(async () => input("days.from").focus());
  expect(document.querySelector("[data-slot=calendar]")).not.toBeNull();
  expect(read().days).toStrictEqual(DEFAULTS.days);
});

it("input re-clicks preserve an open range's navigated month and pending second selection", async () => {
  await mount();
  const button = input("days.from")
    .closest("[data-slot=input-group]")
    ?.querySelector("button[aria-label='Open calendar']");
  await click(button ?? null);
  await click(dayButton("2026-02-10"));
  expect(read().days).toStrictEqual({ from: "2026-02-10", to: null });
  await click(document.querySelector(".rdp-button_next"));
  expect(document.querySelector(".rdp-caption_label")?.textContent).toBe("March 2026");
  await clickTextInput("days.from");
  await clickTextInput("days.to");
  expect(document.activeElement).toBe(input("days.to"));
  expect(input("days.to").selectionStart).toBe(0);
  expect(document.querySelector(".rdp-caption_label")?.textContent).toBe("March 2026");
  expect(read().days).toStrictEqual({ from: "2026-02-10", to: null });
  await click(dayButton("2026-03-12"));
  expect(read().days).toStrictEqual({ from: "2026-02-10", to: "2026-03-12" });
  expect(document.querySelector("[data-slot=calendar]")).toBeNull();
});

// Seed real InputEvent metadata and caret state; completion has no test-only production channel.
async function editNativeInput(
  name: string,
  raw: string,
  event: InputEventInit,
  caret = raw.length,
) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  if (!descriptor?.set) {
    throw new Error("Native value setter missing");
  }
  await act(async () => {
    const element = input(name);
    element.focus();
    descriptor.set?.call(element, raw);
    element.setSelectionRange(caret, caret);
    element.dispatchEvent(new InputEvent("input", { bubbles: true, ...event }));
  });
}
// Deliver beforeinput before its default edit; a canceled one leaves the text to the control.
async function typeNativeCharacters(name: string, text: string) {
  for (const character of text) {
    const element = input(name);
    let allowed = false;
    await act(async () => {
      element.focus();
      allowed = element.dispatchEvent(
        new InputEvent("beforeinput", {
          bubbles: true,
          cancelable: true,
          inputType: "insertText",
          data: character,
        }),
      );
    });
    if (!allowed) {
      continue;
    }
    const start = element.selectionStart ?? element.value.length;
    const end = element.selectionEnd ?? start;
    const raw = element.value.slice(0, start) + character + element.value.slice(end);
    await editNativeInput(
      name,
      raw,
      { inputType: "insertText", data: character },
      start + character.length,
    );
  }
}

it.each(["when", "days.from", "days.to"])(
  "softly completes numeric separators while typing in %s",
  async (name) => {
    await mount({ format: "dd/MM/yyyy" });
    await clickTextInput(name);
    await type(name, "");
    await typeNativeCharacters(name, "10");
    expect(input(name).value).toBe("10/");
    expect(document.activeElement).toBe(input(name));
    expect(document.querySelector("[data-slot=calendar]")).not.toBeNull();
    await typeNativeCharacters(name, "/10/2026");
    expect(input(name).value).toBe("10/10/2026");
    expect(document.activeElement).toBe(input(name));
    expect(submissions).toHaveLength(0);
  },
);

it("separator deletion stays deleted until a new digit resumes the next segment", async () => {
  await mount({ format: "dd/MM/yyyy" });
  await type("day", "");
  await typeNativeCharacters("day", "10");
  expect(input("day").value).toBe("10/");
  await editNativeInput("day", "10", { inputType: "deleteContentBackward", data: null });
  expect(input("day").value).toBe("10");
  await typeNativeCharacters("day", "1");
  expect(input("day").value).toBe("10/1");
  await editNativeInput("day", "10/", { inputType: "deleteContentBackward", data: null });
  await editNativeInput("day", "10", { inputType: "deleteContentBackward", data: null });
  await editNativeInput("day", "1", { inputType: "deleteContentBackward", data: null });
  expect(input("day").value).toBe("1");
  expect(read().day).toBeNull();
});

it("soft completion keeps manual unpadded text and invalid pasted text/model safety", async () => {
  await mount({ format: "dd/MM/yyyy" });
  await editNativeInput("day", "bad01/02/2026!", {
    inputType: "insertFromPaste",
    data: "bad01/02/2026!",
  });
  expect(input("day").value).toBe("bad01/02/2026!");
  expect(read().day).toBe("2026-02-01");
  await act(async () => directSubmit());
  expect(submissions).toHaveLength(0);
  await type("day", "");
  await typeNativeCharacters("day", "1/1/2026");
  expect(input("day").value).toBe("1/1/2026");
  expect(read().day).toBe("2026-01-01");
});

it("keeps middle/selection, composition and history edits raw", async () => {
  await mount({ format: "dd/MM/yyyy" });
  await editNativeInput("day", "19/02/2026", { inputType: "insertText", data: "9" }, 2);
  expect(input("day").value).toBe("19/02/2026");
  expect(input("day").selectionStart).toBe(2);
  await editNativeInput("day", "10", { inputType: "insertText", data: "10" });
  expect(input("day").value).toBe("10");
  await type("day", "1");
  await editNativeInput("day", "10", {
    inputType: "insertCompositionText",
    data: "0",
    isComposing: true,
  });
  expect(input("day").value).toBe("10");
  await editNativeInput("day", "1", { inputType: "historyUndo", data: null });
  expect(input("day").value).toBe("1");
  await editNativeInput("day", "10/", { inputType: "historyRedo", data: null });
  expect(input("day").value).toBe("10/");
});

it("completes full-year canonical text and retires separator drafts on reset/context change", async () => {
  await mount();
  await type("day", "");
  await typeNativeCharacters("day", "00990101");
  expect(input("day").value).toBe("0099-01-01");
  expect(read().day).toBe("0099-01-01");
  await act(async () => reset());
  expect(input("day").value).toBe("2026-02-01");
  await type("day", "");
  await render({ format: "dd/MM/yyyy" });
  await typeNativeCharacters("day", "10");
  expect(input("day").value).toBe("10/");
  await render({ format: "yyyy-MM-dd" });
  expect(input("day").value).toBe("");
  expect(read().day).toBeNull();
});

it("consumes redundant separators and respects canceled native edits", async () => {
  await mount({ format: "dd/MM/yyyy" });
  await type("day", "");
  await typeNativeCharacters("day", "10");
  expect(input("day").value).toBe("10/");
  await typeNativeCharacters("day", "/");
  expect(input("day").value).toBe("10/");
  const prevent = (event: Event) => event.preventDefault();
  input("day").addEventListener("beforeinput", prevent, { capture: true });
  await typeNativeCharacters("day", "1");
  expect(input("day").value).toBe("10/");
});

it("does not transform a tail input event after the browser has already edited", async () => {
  await mount({ format: "dd/MM/yyyy" });
  await type("day", "1");
  await editNativeInput("day", "10", { inputType: "insertText", data: "0" });
  expect(input("day").value).toBe("10");
});

it("leaves maxLength-constrained edits native without a partial separator", async () => {
  await mount({ format: "dd/MM/yyyy", inputSlot: { maxLength: 2 } });
  await type("when", "");
  await typeNativeCharacters("when", "10");
  expect(input("when").value).toBe("10");
});

it.each([false, true])(
  "preserves slot React beforeinput capture=%s callback and cancellation",
  async (capture) => {
    const onBeforeInput = vi.fn<NonNullable<DateInputSlot["onBeforeInput"]>>((event) => {
      event.preventDefault();
    });
    await mount({
      format: "dd/MM/yyyy",
      inputSlot: capture ? { onBeforeInputCapture: onBeforeInput } : { onBeforeInput },
    });
    await type("when", "1");
    let allowed = true;
    await act(async () => {
      const event = new KeyboardEvent("keypress", {
        bubbles: true,
        cancelable: true,
        key: "0",
        charCode: 48,
      });
      Object.defineProperty(event, "which", { value: 48 });
      allowed = input("when").dispatchEvent(event);
    });
    expect(onBeforeInput).toHaveBeenCalledOnce();
    expect(allowed).toBe(false);
    expect(input("when").value).toBe("1");
  },
);

it.each([
  { name: "when", capture: false },
  { name: "days.from", capture: false },
  { name: "days.to", capture: false },
  { name: "when", capture: true },
  { name: "days.from", capture: true },
  { name: "days.to", capture: true },
])(
  "leaves $name native with slot beforeinput capture=$capture without disabling its sibling",
  async ({ name, capture }) => {
    const onBeforeInput = vi.fn<NonNullable<DateInputSlot["onBeforeInput"]>>();
    const props: HarnessProps = { format: "dd/MM/yyyy" };
    const slot: DateInputSlot = capture
      ? { onBeforeInputCapture: onBeforeInput }
      : { onBeforeInput };
    if (name === "when") {
      props.inputSlot = slot;
    } else if (name === "days.from") {
      props.fromInputSlot = slot;
    } else {
      props.toInputSlot = slot;
    }
    await mount(props);
    await type(name, "1");
    await typeNativeCharacters(name, "0");
    expect(input(name).value).toBe("10");

    const other = name === "days.to" ? "days.from" : "days.to";
    await type(other, "");
    await typeNativeCharacters(other, "10");
    expect(input(other).value).toBe("10/");

    await render({ format: "dd/MM/yyyy" });
    await type(name, "1");
    await typeNativeCharacters(name, "0");
    expect(input(name).value).toBe("10/");

    await render(props);
    await type(name, "1");
    await typeNativeCharacters(name, "0");
    expect(input(name).value).toBe("10");
  },
);

it("leaves non-tail, composition, paste and noncancelable beforeinput edits native", async () => {
  await mount({ format: "dd/MM/yyyy" });
  await type("day", "1");
  const events: InputEventInit[] = [
    { inputType: "insertText", data: "0", isComposing: true },
    { inputType: "insertCompositionText", data: "0" },
    { inputType: "insertFromPaste", data: "0" },
    { inputType: "insertText", data: "00" },
    { inputType: "insertText", data: "0", cancelable: false },
    { inputType: "historyUndo", data: null },
  ];
  await act(async () => {
    const element = input("day");
    element.focus();
    for (const event of events) {
      expect(
        element.dispatchEvent(
          new InputEvent("beforeinput", { bubbles: true, cancelable: true, ...event }),
        ),
      ).toBe(true);
    }
    element.setSelectionRange(0, 1);
    expect(
      element.dispatchEvent(
        new InputEvent("beforeinput", {
          bubbles: true,
          cancelable: true,
          inputType: "insertText",
          data: "0",
        }),
      ),
    ).toBe(true);
  });
  expect(input("day").value).toBe("1");
});
