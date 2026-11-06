import { useForm } from "@tanstack/react-form";
import { useEffect, useState } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";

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
let read: () => Model;
let setClock: (value: string | null) => void;
let setOther: () => void;
let submit: () => Promise<void>;
let clearNative: () => void;
const liveStep = { locked: false };
let screen: RenderResult | undefined;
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

// Mount once per test, then rerender the same form with new props so its state carries over.
async function show(props: Props = {}) {
  const element = (
    <I18nextProvider i18n={i18n}>
      <Harness {...props} />
    </I18nextProvider>
  );
  if (screen) {
    await screen.rerender(element);
  } else {
    screen = await render(element);
  }
}
const clock = page.getByRole("textbox", { name: "Clock", exact: true });
const optional = page.getByRole("textbox", { name: "Optional", exact: true });
const seconds = page.getByRole("textbox", { name: "Seconds", exact: true });
const popup = page.getByRole("dialog");
function button(name: string) {
  return page.getByRole("button", { name, exact: true });
}
// A named action inside one field's input group; each clock field has its own Clear and Open.
function actionOf(field: typeof clock, name: string) {
  const group = field.element().closest("[data-slot=input-group]");
  if (!(group instanceof HTMLElement)) {
    throw new Error("Missing input group");
  }
  return page.elementLocator(group).getByRole("button", { name, exact: true });
}
// Focus the clock without a pointer press, as keyboard focus does; Tab from the page start depends on
// where the previous test left the focus navigation point.
async function focusClock() {
  clock.element().focus();
  await expect.element(clock).toHaveFocus();
}
// Replace a field's text in one edit, as the old native-setter helper did.
async function type(value: string, field = clock) {
  await userEvent.fill(field, value);
}

beforeEach(() => {
  screen = undefined;
});
afterEach(() => {
  submissions.length = 0;
  writes.mockClear();
  liveStep.locked = false;
});

it("preserves initial absence and publishes complete minute/second clocks and explicit null clear once", async () => {
  await show();
  await submit();
  expect(submissions[0]).toStrictEqual(DEFAULTS);
  expect(read()).not.toHaveProperty("optional");
  await type("00:00");
  expect(read().clock).toBe("00:00");
  expect(writes).toHaveBeenCalledTimes(1);
  await type("23:59:58", seconds);
  expect(read().seconds).toBe("23:59:58");
  await userEvent.click(actionOf(clock, "Clear time"));
  await expect.poll(() => read().clock).toBeNull();
  expect(writes).toHaveBeenCalledTimes(2);
});
it("retains unresolved text and blocks both native and direct submission until correction", async () => {
  await show();
  await type("09:");
  await expect.element(clock).toHaveValue("09:");
  expect(read().clock).toBe("10:00");
  await submit();
  await userEvent.click(button("Save"));
  expect(submissions).toHaveLength(0);
  await type("09:45");
  await submit();
  expect(submissions.at(-1)?.clock).toBe("09:45");
});
it("keeps finer external strings fully visible and rejects invalid bounds and canonical values", async () => {
  await show({ min: "09:30", max: "17:00" });
  setClock("10:00:12");
  await expect.element(clock).toHaveValue("10:00:12");
  await submit();
  expect(submissions).toHaveLength(0);
  await type("09:00");
  expect(read().clock).toBe("09:00");
  await submit();
  expect(submissions).toHaveLength(0);
  await type("09:30");
  await submit();
  expect(submissions).toHaveLength(1);
  await show({ min: "22:00", max: "06:00" });
  await submit();
  expect(submissions).toHaveLength(1);
});
it("uses focus/click/Alt+Down opening with Escape restoring text focus without reopening", async () => {
  const requests = vi.fn<(open: boolean) => void>();
  await show({ onOpenChange: requests });
  // Keyboard focus, so no click also requests opening.
  await focusClock();
  await expect.element(popup).toBeVisible();
  await expect.element(clock).toHaveFocus();
  expect(requests).toHaveBeenLastCalledWith(true);
  await userEvent.keyboard("{Escape}");
  await expect.element(popup).not.toBeInTheDocument();
  await expect.element(clock).toHaveFocus();
  expect(requests).toHaveBeenCalledTimes(2);
  await show({ openOnFocus: false, onOpenChange: requests });
  // Leave the input for its Clear action and come back by keyboard.
  await userEvent.tab();
  await userEvent.tab({ shift: true });
  await expect.element(clock).toHaveFocus();
  await expect.element(popup).not.toBeInTheDocument();
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
  await expect.element(popup).toBeVisible();
});
it("respects controlled accepted and ignored requests and initialization-only defaultOpen", async () => {
  const requests = vi.fn<(open: boolean) => void>();
  await show({ open: false, defaultOpen: true, onOpenChange: requests });
  await focusClock();
  await expect.element(clock).toHaveFocus();
  await expect.poll(() => requests.mock.calls).toStrictEqual([[true]]);
  await expect.element(popup).not.toBeInTheDocument();
  expect(read().clock).toBe("10:00");
  await show({ open: true, onOpenChange: requests });
  await expect.element(popup).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => requests).toHaveBeenLastCalledWith(false);
  await expect.element(popup).toBeVisible();
  await show({ open: false, onOpenChange: requests });
  await expect.element(popup).not.toBeInTheDocument();
});
it("keeps panel focus stable, leaves missing units as drafts and avoids internal blur", async () => {
  await show();
  setClock(null);
  await expect.element(clock).toHaveValue("");
  await userEvent.click(actionOf(clock, "Open time picker"));
  await userEvent.click(button("Hour 09"));
  expect(read().clock).toBeNull();
  await expect.element(clock).toHaveValue("09:");
  await userEvent.click(button("Minute 30"));
  expect(read().clock).toBe("09:30");
  await expect.element(button("Minute 30")).toHaveFocus();
  await userEvent.keyboard("{ArrowDown}");
  await expect.element(button("Minute 31")).toHaveFocus();
  await userEvent.click(button("Minute 31"));
  expect(read().clock).toBe("09:31");
  await expect.element(button("Minute 31")).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  await expect.element(popup).not.toBeInTheDocument();
  await expect.element(clock).toHaveFocus();
});
it("retires drafts on semantic reset/external replacement but preserves them through unrelated updates and disabled mode", async () => {
  await show();
  await type("11:");
  setOther();
  await expect.poll(() => read().other).toBe("updated");
  await expect.element(clock).toHaveValue("11:");
  await show({ disabled: true });
  await expect.element(clock).toBeDisabled();
  await expect.element(clock).toHaveValue("11:");
  await expect.element(popup).not.toBeInTheDocument();
  await show();
  setClock("13:00");
  await expect.element(clock).toHaveValue("13:00");
  await type("11:");
  await userEvent.click(button("Reset"));
  await expect.element(clock).toHaveValue("10:00");
  await expect.element(popup).not.toBeInTheDocument();
  await type("11:");
  clearNative();
  await expect.element(clock).toHaveValue("10:00");
  await type("11:");
  await show({ readOnly: true });
  await expect.element(clock).not.toBeInTheDocument();
  await submit();
  expect(submissions).toHaveLength(1);
});
it("rejects a late panel mutation after capture acquires a live workflow lock", async () => {
  await show({
    capture: () => {
      liveStep.locked = true;
    },
  });
  // Keyboard focus opens the panel without a click reaching the capture lock first.
  await focusClock();
  await userEvent.click(button("Hour 11"));
  expect(liveStep.locked).toBe(true);
  expect(read().clock).toBe("10:00");
  expect(writes).not.toHaveBeenCalled();
  await show({ locked: true });
  await expect.element(popup).not.toBeInTheDocument();
});

it("uses the current native clock after a capture-phase replacement when choosing a unit", async () => {
  await show({ capture: () => setClock("10:45") });
  await focusClock();
  await userEvent.click(button("Hour 11"));
  await expect.poll(() => read().clock).toBe("11:45");
  expect(writes).toHaveBeenLastCalledWith("11:45");
});

it("deduplicates pointer focus/click requests when a controlled parent keeps the popup closed", async () => {
  const requests = vi.fn<(open: boolean) => void>();
  await show({ open: false, onOpenChange: requests });
  // One real press: pointerdown, focus and click.
  await userEvent.click(clock);
  await expect.element(clock).toHaveFocus();
  expect(requests).toHaveBeenCalledExactlyOnceWith(true);
  await expect.element(popup).not.toBeInTheDocument();
});

it("initializes defaultOpen once and honors explicit click with focus opening disabled", async () => {
  await show({ defaultOpen: true, openOnFocus: false });
  await expect.element(popup).toBeVisible();
  await show({ defaultOpen: false, openOnFocus: false });
  await expect.element(popup).toBeVisible();
  // Escape from inside the open panel, where Base UI put focus.
  await userEvent.keyboard("{Escape}");
  await expect.element(popup).not.toBeInTheDocument();
  await show({ defaultOpen: true, openOnFocus: false });
  // Focus alone does not open with focus opening disabled; an explicit click does.
  await focusClock();
  await expect.element(popup).not.toBeInTheDocument();
  await userEvent.click(clock);
  await expect.element(popup).toBeVisible();
});

it("accepts controlled requests and leaves outside focus alone", async () => {
  const requests = vi.fn<(open: boolean) => void>();
  await show({ acceptOpen: true, onOpenChange: requests });
  await focusClock();
  await expect.element(popup).toBeVisible();
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
  await expect.element(button("Hour 10")).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  await expect.element(popup).not.toBeInTheDocument();
  await expect.element(clock).toHaveFocus();
  expect(requests.mock.calls.map(([open]) => open)).toStrictEqual([true, false]);
  await userEvent.click(clock);
  await expect.element(popup).toBeVisible();
  // Focus moves outside by script: at this viewport the open panel covers the Outside button, and
  // the case is focus leaving, not an outside press.
  button("Outside").element().focus();
  await expect.element(popup).not.toBeInTheDocument();
  await expect.element(button("Outside")).toHaveFocus();
});

it("reports one close request when native reset and semantic reset retire the same draft", async () => {
  const requests = vi.fn<(open: boolean) => void>();
  await show({ onOpenChange: requests });
  await type("11:");
  await userEvent.click(button("Reset"));
  await expect.element(clock).toHaveValue("10:00");
  expect(requests.mock.calls.map(([open]) => open)).toStrictEqual([true, false]);
});

it("explicitly clears an absent clock's unfinished text to null", async () => {
  await show();
  await type("", optional);
  expect(read()).not.toHaveProperty("optional");
  await type("09:", optional);
  await userEvent.click(actionOf(optional, "Clear time"));
  await expect.poll(() => read().optional).toBeNull();
  await expect.element(optional).toHaveValue("");
});

it("retires local text and popup state when the binding name changes", async () => {
  await show();
  await type("09:");
  await expect.element(popup).toBeVisible();
  await show({ name: "rebound" });
  await expect.element(clock).toHaveValue("17:00");
  await expect.element(popup).not.toBeInTheDocument();
  await submit();
  expect(submissions).toHaveLength(1);
  expect(read().clock).toBe("10:00");
});

it("keeps a keyboard entry in each clock column for malformed external units", async () => {
  await show();
  setClock("99:99");
  await expect.element(clock).toHaveValue("99:99");
  await focusClock();
  await expect.element(popup).toBeVisible();
  // Each column's roving tab stop is marked by its data attribute; no role names a column.
  const columns = document.querySelectorAll(
    "[data-clock-column='0'][tabindex='0'], [data-clock-column='1'][tabindex='0']",
  );
  expect(columns).toHaveLength(2);
  await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
  await expect.element(button("Hour 00")).toHaveFocus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(button("Minute 00")).toHaveFocus();
  expect(read().clock).toBe("99:99");
});
