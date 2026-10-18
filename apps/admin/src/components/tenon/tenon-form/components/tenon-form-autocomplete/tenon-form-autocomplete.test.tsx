// @vitest-environment jsdom
import type { Autocomplete } from "@base-ui/react/autocomplete";
import { useForm } from "@tanstack/react-form";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonFormStepContext, TENON_FORM_IDLE_STEP } from "../../hooks/use-tenon-form-scope.ts";
import { TenonForm } from "../../tenon-form.tsx";
import type { TenonFormAutoCompleteProps } from "../../types/tenon-form-autocomplete.types.ts";

type Model = { text: string | null; absent?: string | null; rebound: string | null };
const DEFAULTS: Model = { text: null, rebound: "Sarah" };
const ITEMS = ["Sam", "Sarah", "Samuel"];
const i18n = createI18n();
const writes = vi.fn<(value: string | null) => void>();
const blurs = vi.fn<() => void>();
const submissions: Model[] = [];
let root: ReturnType<typeof createRoot> | undefined;
let read: () => Model;
let submit: () => Promise<void>;
let setText: (value: string | null) => void;
const live = { locked: false };
type Props = Partial<TenonFormAutoCompleteProps> & {
  readOnly?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  locked?: boolean;
  capture?: () => void;
  name?: "text" | "rebound";
};

// Real native fields expose their model and callbacks; popup and composition stay owned by Base UI.
function Harness({
  items = ITEMS,
  readOnly,
  disabled,
  hidden,
  locked = false,
  capture,
  name = "text",
  ...props
}: Props) {
  const form = useForm({
    defaultValues: DEFAULTS,
    onSubmit: ({ value }) => {
      submissions.push(value);
    },
  });
  const { TenonFormAutoComplete } = useTenonFormFields(form);
  useEffect(() => {
    read = () => form.state.values;
    submit = () => form.handleSubmit();
    setText = (value) => form.setFieldValue("text", value);
  }, [form]);
  return (
    <TenonForm form={form} readOnly={readOnly} disabled={disabled} onClickCapture={capture}>
      <TenonFormStepContext.Provider
        value={{ ...TENON_FORM_IDLE_STEP, isLocked: locked, canInteract: () => !live.locked }}
      >
        <TenonFormAutoComplete
          name={name}
          label="Person"
          description="Free text is allowed"
          items={items}
          allowClear
          hidden={hidden}
          {...props}
          listeners={{ onChange: ({ value }) => writes(value), onBlur: () => blurs() }}
        />
        <TenonFormAutoComplete name="absent" label="Optional" items={[]} />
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
function input() {
  const element = document.querySelector('input[name="text"]');
  if (!(element instanceof HTMLInputElement)) {
    throw new Error("Missing person input");
  }
  return element;
}
function option(text: string) {
  return [...document.querySelectorAll('[role="option"]')].find(
    (element) => element.textContent === text,
  );
}
function button(text: string) {
  const element = [...document.querySelectorAll("button")].find(
    (entry) => entry.getAttribute("aria-label") === text || entry.textContent === text,
  );
  if (!element) {
    throw new Error(`Missing ${text}`);
  }
  return element;
}
async function type(value: string) {
  const element = input();
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  await act(async () => {
    element.focus();
    descriptor?.set?.call(element, value);
    element.dispatchEvent(
      new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }),
    );
  });
}
async function click(element: Element | undefined) {
  if (!(element instanceof HTMLElement)) {
    throw new Error("Missing click target");
  }
  await act(async () => element.click());
}
// jsdom has no implicit keyboard form submission; emulate that browser default only if not prevented.
async function key(value: string, composing = false) {
  await act(async () => {
    const event = new KeyboardEvent("keydown", {
      key: value,
      bubbles: true,
      cancelable: true,
      isComposing: composing,
      keyCode: composing ? 229 : undefined,
    });
    const allowed = input().dispatchEvent(event);
    if (allowed && value === "Enter" && !composing) {
      input().form?.requestSubmit();
    }
  });
}
function popup() {
  return document.querySelector("[data-slot=combobox-content][data-open]");
}
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  writes.mockClear();
  blurs.mockClear();
  submissions.length = 0;
  live.locked = false;
  vi.unstubAllGlobals();
});

it("preserves null/absence on mount and writes untrimmed free text and empty Clear", async () => {
  await mount();
  await act(async () => submit());
  expect(submissions[0]).toStrictEqual(DEFAULTS);
  expect(read()).not.toHaveProperty("absent");
  await type("  Unmatched person  ");
  expect(read().text).toBe("  Unmatched person  ");
  await click(button("Clear"));
  expect(read().text).toBe("");
  expect(writes).toHaveBeenCalledTimes(2);
});
it("accepts native suggestions once without submitting and closes while retaining text", async () => {
  await mount();
  await type("Sa");
  expect(option("Sarah")).toBeDefined();
  await click(option("Sarah"));
  expect(read().text).toBe("Sarah");
  expect(submissions).toHaveLength(0);
  expect(writes.mock.calls.map(([value]) => value)).toStrictEqual(["Sa", "Sarah"]);
  await key("ArrowDown");
  await key("Escape");
  expect(read().text).toBe("Sarah");
  expect(popup()).toBeNull();
});
it("retains native highlighted Enter and composition semantics with ordinary free-text submission", async () => {
  await mount();
  await type("Sa");
  await key("ArrowDown");
  await key("Enter");
  expect(read().text).toBe("Sam");
  expect(submissions).toHaveLength(0);
  await type("zz");
  await key("Enter");
  expect(submissions.at(-1)?.text).toBe("zz");
  await type("Sa");
  await key("ArrowDown");
  const before = writes.mock.calls.length;
  await act(async () =>
    input().dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, data: "S" })),
  );
  await key("Enter", true);
  expect(read().text).toBe("Sa");
  expect(writes).toHaveBeenCalledTimes(before);
  await act(async () =>
    input().dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "Sam" })),
  );
});
it("loading removes every selectable old item and does not reopen a user-closed popup", async () => {
  await mount();
  await type("Sa");
  await key("ArrowDown");
  expect(option("Sam")).toBeDefined();
  await render({ loading: true, items: ITEMS });
  expect(document.querySelectorAll('[role="option"]')).toHaveLength(0);
  expect(document.querySelector('[data-slot="autocomplete-status"]')?.textContent).toBe(
    "Loading suggestions…",
  );
  await key("Enter");
  expect(read().text).toBe("Sa");
  expect(submissions.at(-1)?.text).toBe("Sa");
  await key("ArrowDown");
  await key("Escape");
  expect(popup()).toBeNull();
  await render({ loading: false, items: ["Sam", "Sandy"] });
  expect(popup()).toBeNull();
  expect(read().text).toBe("Sa");
});
it("settled empty and failed reads preserve schema-valid free text", async () => {
  await mount({ items: [] });
  await type("No directory match");
  expect(document.querySelector('[data-slot="autocomplete-empty"] p')?.textContent).toContain(
    "No suggestions",
  );
  await act(async () => submit());
  expect(submissions.at(-1)?.text).toBe("No directory match");
  await render({ loading: true, items: ITEMS });
  await render({ loading: false, items: [] });
  expect(read().text).toBe("No directory match");
});
it("supports caller filtering=null and real native change details/cancellation", async () => {
  const onValueChange = vi.fn<NonNullable<Autocomplete.Root.Props<string>["onValueChange"]>>();
  await mount({ items: ["External result"], slotProps: { root: { filter: null, onValueChange } } });
  await type("unrelated");
  expect(option("External result")).toBeDefined();
  await click(option("External result"));
  expect(onValueChange).toHaveBeenLastCalledWith(
    "External result",
    expect.objectContaining({ reason: "item-press", event: expect.any(MouseEvent) }),
  );
  const onCancel: NonNullable<
    NonNullable<NonNullable<TenonFormAutoCompleteProps["slotProps"]>["root"]>["onValueChange"]
  > = (_value, details) => details.cancel();
  await render({ slotProps: { root: { onValueChange: onCancel } } });
  await type("Blocked");
  expect(read().text).toBe("External result");
});
it("external replacement and semantic Reset close suggestions without rewriting absence", async () => {
  await mount();
  await type("Sa");
  expect(popup()).not.toBeNull();
  await act(async () => setText("External"));
  expect(input().value).toBe("External");
  expect(popup()).toBeNull();
  await type("Sa");
  await click(button("Reset"));
  expect(input().value).toBe("");
  expect(read()).toStrictEqual(DEFAULTS);
  expect(popup()).toBeNull();
});
it("keeps ordinary read-only/disabled/hidden model behavior and rejects late workflow mutations", async () => {
  await mount();
  await type("Sa");
  await render({ disabled: true });
  expect(popup()).toBeNull();
  expect(input().disabled).toBe(true);
  expect(read().text).toBe("Sa");
  await render({ readOnly: true });
  expect(document.querySelector('[role="combobox"]')).toBeNull();
  expect(document.body.textContent).toContain("Sa");
  await render({ hidden: true });
  await act(async () => submit());
  expect(submissions.at(-1)?.text).toBe("Sa");
  await render({
    capture: () => {
      live.locked = true;
    },
  });
  await type("Sa");
  await key("ArrowDown");
  await click(option("Sam"));
  expect(read().text).toBe("Sa");
  await render({ locked: true });
  expect(popup()).toBeNull();
});
it("takes the no-op decision from current native value after a capture-phase write", async () => {
  let captured = false;
  await mount({
    capture: () => {
      if (!captured) {
        captured = true;
        setText("Sam");
      }
    },
  });
  await type("Sa");
  await click(option("Sam"));
  expect(read().text).toBe("Sam");
  expect(writes.mock.calls.map(([value]) => value)).toStrictEqual(["Sa", "Sam"]);
});

it("retires the native suggestion view when the binding name changes", async () => {
  await mount();
  await type("Sa");
  expect(popup()).not.toBeNull();
  await render({ name: "rebound" });
  expect(document.querySelector<HTMLInputElement>('input[name="rebound"]')?.value).toBe("Sarah");
  expect(popup()).toBeNull();
  expect(read().text).toBe("Sa");
});

it("rechecks a live workflow lock acquired by the native open callback", async () => {
  await mount({
    slotProps: {
      root: {
        onOpenChange: () => {
          live.locked = true;
        },
      },
    },
  });
  await key("ArrowDown");
  expect(popup()).toBeNull();
});
