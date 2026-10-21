// @vitest-environment jsdom
import { useForm, useSelector } from "@tanstack/react-form";
import { act, StrictMode, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormDraftRevision } from "./hooks/use-tenon-form-draft.ts";
import { useTenonFormFields } from "./hooks/use-tenon-form-fields.tsx";
import { useTenonFormScope } from "./hooks/use-tenon-form-scope.ts";
import type { TenonFormScope } from "./hooks/use-tenon-form-scope.ts";
import { TenonForm } from "./tenon-form.tsx";

type Model = {
  budget: number | null;
  tags: string[];
  clock: string | null;
  day: string | null;
  timestamp: string | null;
  range: { from: string | null; to: string | null };
};
const DEFAULTS: Model = {
  budget: 7,
  tags: [],
  clock: null,
  day: "2026-10-01",
  timestamp: "2026-10-01T10:00",
  range: { from: null, to: null },
};
type Kind = "number" | "tags" | "time" | "date" | "date-time" | "range";
type Form = ReturnType<typeof useDraftForm>;
const ports = new Map<string, { form: Form; scope: TenonFormScope }>();
let root: ReturnType<typeof createRoot> | undefined;
const i18n = createI18n();

// Real native models retain their original references through all local-only edits.
function useDraftForm() {
  return useForm({ defaultValues: DEFAULTS });
}
function Save({ form, id }: { form: Form; id: string }) {
  const scope = useTenonFormScope(form.store);
  useTenonFormDraftRevision(form.store);
  const isDefaultValue = useSelector(form.store, (state) => state.isDefaultValue);
  useLayoutEffect(() => {
    const port = { form, scope };
    ports.set(id, port);
    return () => {
      if (ports.get(id) === port) {
        ports.delete(id);
      }
    };
  }, [form, scope, id]);
  return (
    <button
      type="submit"
      aria-label={`Save ${id}`}
      disabled={isDefaultValue && !scope.hasAnyDraft()}
    >
      Save
    </button>
  );
}
function Harness({
  id = "primary",
  kind = "number",
  binding = "one",
}: {
  id?: string;
  kind?: Kind;
  binding?: string;
}) {
  const form = useDraftForm();
  const {
    TenonFormNumberInput,
    TenonFormTagInput,
    TenonFormTimePicker,
    TenonFormDatePicker,
    TenonFormDateRangePicker,
  } = useTenonFormFields(form);
  return (
    <section aria-label={id}>
      <TenonForm form={form} layout="vertical">
        {kind === "number" && (
          <TenonFormNumberInput key={binding} name="budget" label="Budget" allowNegative />
        )}
        {kind === "tags" && <TenonFormTagInput key={binding} name="tags" label="Tags" allowClear />}
        {kind === "time" && (
          <TenonFormTimePicker
            key={binding}
            name="clock"
            label="Clock"
            allowClear
            openOnFocus={false}
          />
        )}
        {kind === "date" && (
          <TenonFormDatePicker
            key={binding}
            name="day"
            label="Day"
            valueType="string"
            format="yyyy-MM-dd"
            allowClear
            openOnFocus={false}
          />
        )}
        {kind === "date-time" && (
          <TenonFormDatePicker
            key={binding}
            name="timestamp"
            label="Timestamp"
            valueType="string"
            format="yyyy-MM-dd"
            showTime
            allowClear
            openOnFocus={false}
          />
        )}
        {kind === "range" && (
          <TenonFormDateRangePicker
            key={binding}
            name="range"
            label="Range"
            valueType="string"
            format="yyyy-MM-dd"
            allowClear
            openOnFocus={false}
          />
        )}
        <Save form={form} id={id} />
        <button type="reset">Reset</button>
        <button type="button">Outside</button>
      </TenonForm>
    </section>
  );
}
beforeEach(() => {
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
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  ports.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function render(kind: Kind, binding = "one", second = false) {
  root ??= createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () =>
    root?.render(
      <StrictMode>
        <I18nextProvider i18n={i18n}>
          <Harness kind={kind} binding={binding} />
          {second && <Harness id="other" kind={kind} />}
        </I18nextProvider>
      </StrictMode>,
    ),
  );
}
function section(id = "primary") {
  const element = document.querySelector(`section[aria-label="${id}"]`);
  if (!element) {
    throw new Error("Form section missing");
  }
  return element;
}
function port(id = "primary") {
  const value = ports.get(id);
  if (!value) {
    throw new Error("Native Form port missing");
  }
  return value;
}
function input(name: string, id = "primary") {
  const element = section(id).querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Input ${name} missing`);
  }
  return element;
}
function button(label: string, owner: ParentNode = document) {
  const element = [...owner.querySelectorAll("button")].find(
    (item) => item.getAttribute("aria-label") === label || item.textContent === label,
  );
  if (!(element instanceof HTMLButtonElement)) {
    throw new Error(`Button ${label} missing`);
  }
  return element;
}
async function type(name: string, value: string, id = "primary") {
  const element = input(name, id);
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  await act(async () => {
    element.focus();
    descriptor?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function click(label: string, owner: ParentNode = document) {
  await act(async () => button(label, owner).click());
}
async function escape(element: HTMLElement) {
  await act(async () =>
    element.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
}

it("invalidates the native Save reader for NumberInput reversion and true-to-true local text", async () => {
  await render("number");
  await type("budget", "9");
  await type("budget", "7");
  const values = port().form.store.get().values;
  await type("budget", "-");
  expect(port().form.store.get().values).toBe(values);
  expect(button("Save primary").disabled).toBe(false);
  const revision = port().scope.getDraftRevision();
  await type("budget", "-.");
  expect(port().scope.getDraftRevision()).toBeGreaterThan(revision);
  expect(port().form.store.get().values).toBe(values);
  await act(async () => port().form.reset());
  expect(port().scope.hasAnyDraft()).toBe(false);
  expect(button("Save primary").disabled).toBe(true);
});
it("preserves draft registration through transient metadata and retires actual same-name bindings", async () => {
  await render("number");
  await type("budget", "-");
  const revision = port().scope.getDraftRevision();
  const previousInput = input("budget");
  await act(async () =>
    port().form.setFieldMeta("budget", (meta) => ({
      ...meta,
      errorMap: { ...meta.errorMap, onBlur: "Keep metadata" },
    })),
  );
  expect(port().scope.getDraftRevision()).toBe(revision);
  expect(input("budget")).toBe(previousInput);
  expect(input("budget").value).toBe("-");
  await render("number", "replacement");
  expect(input("budget")).not.toBe(previousInput);
  expect(port().scope.getDraftRevision()).toBeGreaterThan(revision);
  expect(port().scope.hasAnyDraft()).toBe(false);
  const retired = port().scope.getDraftRevision();
  await act(async () => previousInput.dispatchEvent(new Event("input", { bubbles: true })));
  expect(port().scope.getDraftRevision()).toBe(retired);
});
it("keeps two actual same-name Forms isolated under StrictMode", async () => {
  await render("number", "one", true);
  const revision = port("other").scope.getDraftRevision();
  await type("budget", "-");
  expect(port().scope.hasAnyDraft()).toBe(true);
  expect(port("other").scope.hasAnyDraft()).toBe(false);
  expect(port("other").scope.getDraftRevision()).toBe(revision);
  expect(button("Save other").disabled).toBe(true);
});
it("publishes TagInput Escape, Clear and compound/window departure without canonical writes", async () => {
  await render("tags");
  const values = port().form.store.get().values;
  await type("tags", "first");
  const first = port().scope.getDraftRevision();
  await type("tags", "second");
  expect(port().scope.getDraftRevision()).toBeGreaterThan(first);
  expect(button("Save primary").disabled).toBe(false);
  const escapeRevision = port().scope.getDraftRevision();
  await escape(input("tags"));
  expect(port().scope.getDraftRevision()).toBeGreaterThan(escapeRevision);
  expect(port().scope.hasAnyDraft()).toBe(false);
  expect(button("Save primary").disabled).toBe(true);
  await type("tags", "clear");
  expect(button("Save primary").disabled).toBe(false);
  const clearRevision = port().scope.getDraftRevision();
  await click(i18n.t("form.tags.clear"));
  expect(port().scope.getDraftRevision()).toBeGreaterThan(clearRevision);
  expect(port().scope.hasAnyDraft()).toBe(false);
  expect(button("Save primary").disabled).toBe(true);
  await type("tags", "blur");
  expect(button("Save primary").disabled).toBe(false);
  const blurRevision = port().scope.getDraftRevision();
  await act(async () => button("Outside", section()).focus());
  expect(port().scope.getDraftRevision()).toBeGreaterThan(blurRevision);
  expect(port().scope.hasAnyDraft()).toBe(false);
  expect(button("Save primary").disabled).toBe(true);
  await type("tags", "window");
  expect(button("Save primary").disabled).toBe(false);
  const pagehideRevision = port().scope.getDraftRevision();
  await act(async () => window.dispatchEvent(new Event("pagehide")));
  expect(port().scope.getDraftRevision()).toBeGreaterThan(pagehideRevision);
  expect(port().scope.hasAnyDraft()).toBe(false);
  expect(button("Save primary").disabled).toBe(true);
  await type("tags", "window blur");
  expect(button("Save primary").disabled).toBe(false);
  const windowRevision = port().scope.getDraftRevision();
  await act(async () => window.dispatchEvent(new Event("blur")));
  expect(port().scope.getDraftRevision()).toBeGreaterThan(windowRevision);
  expect(port().scope.hasAnyDraft()).toBe(false);
  expect(button("Save primary").disabled).toBe(true);
  await type("tags", "hidden");
  expect(button("Save primary").disabled).toBe(false);
  const hiddenRevision = port().scope.getDraftRevision();
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  expect(port().scope.getDraftRevision()).toBeGreaterThan(hiddenRevision);
  expect(port().scope.hasAnyDraft()).toBe(false);
  expect(button("Save primary").disabled).toBe(true);
  expect(port().form.store.get().values).toBe(values);
});
it("retires TagInput drafts on native/equal semantic reset and current binding replacement", async () => {
  await render("tags");
  await type("tags", "native");
  expect(button("Save primary").disabled).toBe(false);
  const nativeRevision = port().scope.getDraftRevision();
  await act(async () => port().form.reset());
  expect(port().scope.getDraftRevision()).toBeGreaterThan(nativeRevision);
  expect(port().scope.hasAnyDraft()).toBe(false);
  expect(button("Save primary").disabled).toBe(true);
  await type("tags", "semantic");
  expect(button("Save primary").disabled).toBe(false);
  const semanticRevision = port().scope.getDraftRevision();
  await click("Reset", section());
  expect(port().scope.getDraftRevision()).toBeGreaterThan(semanticRevision);
  expect(port().scope.hasAnyDraft()).toBe(false);
  expect(button("Save primary").disabled).toBe(true);
  await type("tags", "retire");
  expect(button("Save primary").disabled).toBe(false);
  const revision = port().scope.getDraftRevision();
  await render("tags", "replacement");
  expect(port().scope.getDraftRevision()).toBeGreaterThan(revision);
  expect(port().scope.hasAnyDraft()).toBe(false);
  expect(button("Save primary").disabled).toBe(true);
});
it("notifies TimePicker popup-only missing-unit edits and semantic retirement", async () => {
  await render("time");
  const values = port().form.store.get().values;
  await click("Open time picker");
  await click("Hour 09");
  expect(port().scope.hasAnyDraft()).toBe(true);
  expect(button("Save primary").disabled).toBe(false);
  const revision = port().scope.getDraftRevision();
  await click("Hour 10");
  expect(port().scope.getDraftRevision()).toBeGreaterThan(revision);
  expect(port().form.store.get().values).toBe(values);
  await click("Reset", section());
  expect(port().scope.hasAnyDraft()).toBe(false);
  expect(button("Save primary").disabled).toBe(true);
});
it("notifies date-only and range draft-to-draft edits while keeping native values unchanged", async () => {
  const cases = [
    { kind: "date", name: "day" },
    { kind: "range", name: "range.from" },
  ] as const;
  expect(cases).toHaveLength(2);
  for (const { kind, name } of cases) {
    await render(kind);
    const values = port().form.store.get().values;
    await type(name, "invalid");
    const revision = port().scope.getDraftRevision();
    await type(name, "still invalid");
    expect(port().scope.getDraftRevision()).toBeGreaterThan(revision);
    expect(port().form.store.get().values).toBe(values);
    expect(port().scope.hasAnyDraft()).toBe(true);
    await click("Reset", section());
    expect(port().scope.hasAnyDraft()).toBe(false);
  }
});
it("notifies quiet DateTime popup staging and accepted Escape without any DOM input event", async () => {
  await render("date-time");
  const values = port().form.store.get().values;
  await click("Open calendar");
  await click("Hour 11");
  expect(port().scope.hasAnyDraft()).toBe(true);
  expect(button("Save primary").disabled).toBe(false);
  const revision = port().scope.getDraftRevision();
  await click("Hour 12");
  expect(port().scope.getDraftRevision()).toBeGreaterThan(revision);
  expect(port().form.store.get().values).toBe(values);
  await escape(input("timestamp"));
  expect(port().scope.hasAnyDraft()).toBe(false);
  expect(port().form.store.get().values).toBe(values);
  expect(button("Save primary").disabled).toBe(true);
});
