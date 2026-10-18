// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonFormStepContext, TENON_FORM_IDLE_STEP } from "../../hooks/use-tenon-form-scope.ts";
import { TenonForm } from "../../tenon-form.tsx";
import type { TenonFormTimePickerProps } from "../../types/tenon-form-time.types.ts";

type Model = {
  clock: string | null;
  optional?: string | null;
  seconds: string | null;
  other: string;
  rebound: string | null;
};
const DEFAULTS: Model = {
  clock: "10:00",
  seconds: "12:30:45",
  other: "unchanged",
  rebound: "17:00",
};
const i18n = createI18n();
const writes = vi.fn<(value: string | null) => void>();
const submissions: Model[] = [];
let root: ReturnType<typeof createRoot> | undefined;
let read: () => Model;
let setClock: (value: string | null) => void;
let setOther: () => void;
let submit: () => Promise<void>;
let clearNative: () => void;
const liveStep = { locked: false };
type Props = TenonFormTimePickerProps & {
  disabled?: boolean;
  readOnly?: boolean;
  hidden?: boolean;
  locked?: boolean;
  acceptOpen?: boolean;
  capture?: () => void;
  business?: () => string | undefined;
  name?: "clock" | "rebound";
};

// Public bound members keep the real native store, events and semantic reset owner in the fixture.
function Harness({
  disabled,
  readOnly,
  hidden,
  locked = false,
  acceptOpen,
  capture,
  business,
  name = "clock",
  ...props
}: Props) {
  const form = useForm({
    defaultValues: DEFAULTS,
    onSubmit: ({ value }) => {
      submissions.push(value);
    },
  });
  const { TenonFormTimePicker } = useTenonFormFields(form);
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    read = () => form.state.values;
    setClock = (value) => form.setFieldValue("clock", value);
    setOther = () => form.setFieldValue("other", "updated");
    submit = () => form.handleSubmit();
    clearNative = () => form.reset();
  }, [form]);
  return (
    <TenonForm form={form} disabled={disabled} readOnly={readOnly} onClickCapture={capture}>
      <TenonFormStepContext.Provider
        value={{ ...TENON_FORM_IDLE_STEP, isLocked: locked, canInteract: () => !liveStep.locked }}
      >
        <TenonFormTimePicker
          name={name}
          label="Clock"
          description="Appointment time"
          allowClear
          hidden={hidden}
          {...props}
          open={acceptOpen ? isOpen : props.open}
          onOpenChange={(next) => {
            props.onOpenChange?.(next);
            if (acceptOpen) {
              setIsOpen(next);
            }
          }}
          validators={{ onSubmit: business }}
          listeners={{ onChange: ({ value }) => writes(value) }}
        />
        <TenonFormTimePicker name="optional" label="Optional" allowClear openOnFocus={false} />
        <TenonFormTimePicker name="seconds" label="Seconds" precision="second" allowClear />
      </TenonFormStepContext.Provider>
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
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await render(props);
}
function input(name = "clock") {
  const element = document.querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Missing input ${name}`);
  }
  return element;
}
function button(label: string) {
  const element = [...document.querySelectorAll("button")].find(
    (entry) => entry.getAttribute("aria-label") === label || entry.textContent === label,
  );
  if (!element) {
    throw new Error(`Missing button ${label}`);
  }
  return element;
}
async function type(value: string, name = "clock") {
  const element = input(name);
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  await act(async () => {
    element.focus();
    descriptor?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function click(label: string) {
  await act(async () => button(label).click());
}
async function key(element: Element, value: string, altKey = false) {
  await act(async () =>
    element.dispatchEvent(
      new KeyboardEvent("keydown", { key: value, altKey, bubbles: true, cancelable: true }),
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
  submissions.length = 0;
  writes.mockClear();
  liveStep.locked = false;
  vi.unstubAllGlobals();
});

it("preserves initial absence and publishes complete minute/second clocks and explicit null clear once", async () => {
  await mount();
  await act(async () => submit());
  expect(submissions[0]).toStrictEqual(DEFAULTS);
  expect(read()).not.toHaveProperty("optional");
  await type("00:00");
  expect(read().clock).toBe("00:00");
  expect(writes).toHaveBeenCalledTimes(1);
  await type("23:59:58", "seconds");
  expect(read().seconds).toBe("23:59:58");
  await click("Clear time");
  expect(read().clock).toBeNull();
  expect(writes).toHaveBeenCalledTimes(2);
});
it("retains unresolved text and blocks both native and direct submission until correction", async () => {
  await mount();
  await type("09:");
  expect(input().value).toBe("09:");
  expect(read().clock).toBe("10:00");
  await act(async () => submit());
  await click("Save");
  expect(submissions).toHaveLength(0);
  await type("09:45");
  await act(async () => submit());
  expect(submissions.at(-1)?.clock).toBe("09:45");
});
it("keeps finer external strings fully visible and rejects invalid bounds and canonical values", async () => {
  await mount({ min: "09:30", max: "17:00" });
  await act(async () => setClock("10:00:12"));
  expect(input().value).toBe("10:00:12");
  await act(async () => submit());
  expect(submissions).toHaveLength(0);
  await type("09:00");
  expect(read().clock).toBe("09:00");
  await act(async () => submit());
  expect(submissions).toHaveLength(0);
  await type("09:30");
  await act(async () => submit());
  expect(submissions).toHaveLength(1);
  await render({ min: "22:00", max: "06:00" });
  await act(async () => submit());
  expect(submissions).toHaveLength(1);
});
it("uses focus/click/Alt+Down opening with Escape restoring text focus without reopening", async () => {
  const requests = vi.fn<(open: boolean) => void>();
  await mount({ onOpenChange: requests });
  await act(async () => input().focus());
  expect(popup()).not.toBeNull();
  expect(document.activeElement).toBe(input());
  expect(requests).toHaveBeenLastCalledWith(true);
  await key(input(), "Escape");
  expect(popup()).toBeNull();
  expect(document.activeElement).toBe(input());
  expect(requests).toHaveBeenCalledTimes(2);
  await render({ openOnFocus: false, onOpenChange: requests });
  await act(async () => {
    button("Outside").focus();
    input().focus();
  });
  expect(popup()).toBeNull();
  await key(input(), "ArrowDown", true);
  expect(popup()).not.toBeNull();
});
it("respects controlled accepted and ignored requests and initialization-only defaultOpen", async () => {
  const requests = vi.fn<(open: boolean) => void>();
  await mount({ open: false, defaultOpen: true, onOpenChange: requests });
  await act(async () => input().focus());
  expect(popup()).toBeNull();
  expect(requests).toHaveBeenCalledOnce();
  expect(read().clock).toBe("10:00");
  await render({ open: true, onOpenChange: requests });
  await key(input(), "Escape");
  expect(popup()).not.toBeNull();
  await render({ open: false, onOpenChange: requests });
  expect(popup()).toBeNull();
});
it("keeps panel focus stable, leaves missing units as drafts and avoids internal blur", async () => {
  await mount();
  await act(async () => setClock(null));
  await click("Open time picker");
  await click("Hour 09");
  expect(read().clock).toBeNull();
  expect(input().value).toBe("09:");
  await click("Minute 30");
  expect(read().clock).toBe("09:30");
  const focused = button("Minute 30");
  await act(async () => focused.focus());
  await key(focused, "ArrowDown");
  expect(document.activeElement).toBe(button("Minute 31"));
  await click("Minute 31");
  expect(read().clock).toBe("09:31");
  expect(document.activeElement).toBe(button("Minute 31"));
  await key(button("Minute 31"), "Escape");
  expect(popup()).toBeNull();
  expect(document.activeElement).toBe(input());
});
it("retires drafts on semantic reset/external replacement but preserves them through unrelated updates and disabled mode", async () => {
  await mount();
  await type("11:");
  await act(async () => setOther());
  expect(input().value).toBe("11:");
  await render({ disabled: true });
  expect(input().value).toBe("11:");
  expect(popup()).toBeNull();
  await render();
  await act(async () => setClock("13:00"));
  expect(input().value).toBe("13:00");
  await type("11:");
  await click("Reset");
  expect(input().value).toBe("10:00");
  expect(popup()).toBeNull();
  await type("11:");
  await act(async () => clearNative());
  expect(input().value).toBe("10:00");
  await type("11:");
  await render({ readOnly: true });
  await act(async () => submit());
  expect(submissions).toHaveLength(1);
});
it("rejects a late panel mutation after capture acquires a live workflow lock", async () => {
  await mount({
    capture: () => {
      liveStep.locked = true;
    },
  });
  await act(async () => input().focus());
  await click("Hour 11");
  expect(read().clock).toBe("10:00");
  expect(writes).not.toHaveBeenCalled();
  await render({ locked: true });
  expect(popup()).toBeNull();
});

it("uses the current native clock after a capture-phase replacement when choosing a unit", async () => {
  await mount({ capture: () => setClock("10:45") });
  await act(async () => input().focus());
  await click("Hour 11");
  expect(read().clock).toBe("11:45");
  expect(writes).toHaveBeenLastCalledWith("11:45");
});

it("deduplicates pointer focus/click requests when a controlled parent keeps the popup closed", async () => {
  const requests = vi.fn<(open: boolean) => void>();
  await mount({ open: false, onOpenChange: requests });
  await act(async () => {
    input().dispatchEvent(new Event("pointerdown", { bubbles: true }));
    input().focus();
    input().click();
  });
  expect(requests).toHaveBeenCalledExactlyOnceWith(true);
  expect(popup()).toBeNull();
});

it("initializes defaultOpen once and honors explicit click with focus opening disabled", async () => {
  await mount({ defaultOpen: true, openOnFocus: false });
  expect(popup()).not.toBeNull();
  await render({ defaultOpen: false, openOnFocus: false });
  expect(popup()).not.toBeNull();
  await key(input(), "Escape");
  await render({ defaultOpen: true, openOnFocus: false });
  expect(popup()).toBeNull();
  await act(async () => input().focus());
  expect(popup()).toBeNull();
  await act(async () => input().click());
  expect(popup()).not.toBeNull();
});

it("accepts controlled requests and leaves outside focus alone", async () => {
  const requests = vi.fn<(open: boolean) => void>();
  await mount({ acceptOpen: true, onOpenChange: requests });
  await act(async () => input().focus());
  expect(popup()).not.toBeNull();
  await key(input(), "ArrowDown", true);
  expect(document.activeElement).toBe(button("Hour 10"));
  await key(button("Hour 10"), "Escape");
  expect(popup()).toBeNull();
  expect(document.activeElement).toBe(input());
  expect(requests.mock.calls.map(([open]) => open)).toStrictEqual([true, false]);
  await act(async () => input().click());
  await act(async () => button("Outside").focus());
  expect(popup()).toBeNull();
  expect(document.activeElement).toBe(button("Outside"));
});

it("reports one close request when native reset and semantic reset retire the same draft", async () => {
  const requests = vi.fn<(open: boolean) => void>();
  await mount({ onOpenChange: requests });
  await type("11:");
  await click("Reset");
  expect(input().value).toBe("10:00");
  expect(requests.mock.calls.map(([open]) => open)).toStrictEqual([true, false]);
});

it("explicitly clears an absent clock's unfinished text to null", async () => {
  await mount();
  await type("", "optional");
  expect(read()).not.toHaveProperty("optional");
  await type("09:", "optional");
  const clear = input("optional")
    .closest("[data-slot=input-group]")
    ?.querySelector<HTMLButtonElement>('button[aria-label="Clear time"]');
  if (!clear) {
    throw new Error("Missing optional clock Clear");
  }
  await act(async () => clear.click());
  expect(read().optional).toBeNull();
  expect(input("optional").value).toBe("");
});

it("retires local text and popup state when the binding name changes", async () => {
  await mount();
  await type("09:");
  expect(popup()).not.toBeNull();
  await render({ name: "rebound" });
  expect(input("rebound").value).toBe("17:00");
  expect(popup()).toBeNull();
  await act(async () => submit());
  expect(submissions).toHaveLength(1);
  expect(read().clock).toBe("10:00");
});

it("keeps a keyboard entry in each clock column for malformed external units", async () => {
  await mount();
  await act(async () => setClock("99:99"));
  await act(async () => input().focus());
  const columns = document.querySelectorAll(
    "[data-clock-column='0'][tabindex='0'], [data-clock-column='1'][tabindex='0']",
  );
  expect(columns).toHaveLength(2);
  await key(input(), "ArrowDown", true);
  expect(document.activeElement).toBe(button("Hour 00"));
  await key(button("Hour 00"), "ArrowRight");
  expect(document.activeElement).toBe(button("Minute 00"));
  expect(read().clock).toBe("99:99");
});
