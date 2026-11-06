import { useForm, useSelector } from "@tanstack/react-form";
import { StrictMode, useLayoutEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";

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
let screen: RenderResult | undefined;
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
beforeEach(async () => {
  // The old matchMedia stub answered every query false: a fine-pointer desktop.
  await page.viewport(1280, 800);
});
afterEach(() => {
  screen = undefined;
  ports.clear();
  vi.restoreAllMocks();
});
async function mount(kind: Kind, binding = "one", second = false) {
  const tree = (
    <StrictMode>
      <I18nextProvider i18n={i18n}>
        <Harness kind={kind} binding={binding} />
        {second && <Harness id="other" kind={kind} />}
      </I18nextProvider>
    </StrictMode>
  );
  if (screen) {
    await screen.rerender(tree);
  } else {
    screen = await render(tree);
  }
}
function port(id = "primary") {
  const value = ports.get(id);
  if (!value) {
    throw new Error("Native Form port missing");
  }
  return value;
}
const primary = page.getByRole("region", { name: "primary" });
function save(id = "primary") {
  return page.getByRole("button", { name: `Save ${id}` });
}
// Replaces the field's text with a user's selection-wide keystrokes; focus stays in the field.
async function type(field: Locator, value: string) {
  await userEvent.tripleClick(field);
  await userEvent.keyboard(value);
}
// A draft revision strictly after the given one.
function revisedAfter(revision: number) {
  return expect.poll(() => port().scope.getDraftRevision()).toBeGreaterThan(revision);
}

it("invalidates the native Save reader for NumberInput reversion and true-to-true local text", async () => {
  await mount("number");
  const budget = primary.getByRole("textbox", { name: "Budget" });
  await type(budget, "9");
  await type(budget, "7");
  await expect.element(budget).toHaveValue("7");
  const values = port().form.store.get().values;
  await type(budget, "-");
  await expect.element(save()).toBeEnabled();
  expect(port().form.store.get().values).toBe(values);
  const revision = port().scope.getDraftRevision();
  await userEvent.keyboard(".");
  await expect.element(budget).toHaveValue("-.");
  await revisedAfter(revision);
  expect(port().form.store.get().values).toBe(values);
  port().form.reset();
  await expect.element(save()).toBeDisabled();
  expect(port().scope.hasAnyDraft()).toBe(false);
});
it("preserves draft registration through transient metadata and retires actual same-name bindings", async () => {
  await mount("number");
  const budget = primary.getByRole("textbox", { name: "Budget" });
  await type(budget, "-");
  await expect.element(save()).toBeEnabled();
  const revision = port().scope.getDraftRevision();
  const previousInput = budget.element();
  port().form.setFieldMeta("budget", (meta) => ({
    ...meta,
    errorMap: { ...meta.errorMap, onBlur: "Keep metadata" },
  }));
  await expect.element(budget).toHaveAccessibleDescription("Keep metadata");
  expect(port().scope.getDraftRevision()).toBe(revision);
  expect(budget.element()).toBe(previousInput);
  await expect.element(budget).toHaveValue("-");
  await mount("number", "replacement");
  await expect.poll(() => budget.element()).not.toBe(previousInput);
  await revisedAfter(revision);
  expect(port().scope.hasAnyDraft()).toBe(false);
  await expect.element(save()).toBeDisabled();
  const retired = port().scope.getDraftRevision();
  // No user can type into the unmounted input; a late event on it reaches no current draft.
  previousInput.dispatchEvent(new Event("input", { bubbles: true }));
  expect(port().scope.getDraftRevision()).toBe(retired);
});
it("keeps two actual same-name Forms isolated under StrictMode", async () => {
  await mount("number", "one", true);
  const revision = port("other").scope.getDraftRevision();
  await type(primary.getByRole("textbox", { name: "Budget" }), "-");
  await expect.element(save()).toBeEnabled();
  expect(port().scope.hasAnyDraft()).toBe(true);
  expect(port("other").scope.hasAnyDraft()).toBe(false);
  expect(port("other").scope.getDraftRevision()).toBe(revision);
  await expect.element(save("other")).toBeDisabled();
});
it("publishes TagInput Escape, Clear and compound/window departure without canonical writes", async () => {
  await mount("tags");
  const tags = primary.getByRole("textbox", { name: "Tags" });
  const values = port().form.store.get().values;
  await type(tags, "first");
  await expect.element(save()).toBeEnabled();
  const first = port().scope.getDraftRevision();
  await type(tags, "second");
  await revisedAfter(first);
  await expect.element(save()).toBeEnabled();
  const escapeRevision = port().scope.getDraftRevision();
  await userEvent.keyboard("{Escape}");
  await revisedAfter(escapeRevision);
  await expect.element(save()).toBeDisabled();
  expect(port().scope.hasAnyDraft()).toBe(false);
  await type(tags, "clear");
  await expect.element(save()).toBeEnabled();
  const clearRevision = port().scope.getDraftRevision();
  await userEvent.click(primary.getByRole("button", { name: i18n.t("form.tags.clear") }));
  await revisedAfter(clearRevision);
  await expect.element(save()).toBeDisabled();
  expect(port().scope.hasAnyDraft()).toBe(false);
  await type(tags, "blur");
  await expect.element(save()).toBeEnabled();
  const blurRevision = port().scope.getDraftRevision();
  await userEvent.click(primary.getByRole("button", { name: "Outside" }));
  await revisedAfter(blurRevision);
  await expect.element(save()).toBeDisabled();
  expect(port().scope.hasAnyDraft()).toBe(false);
  // Headless Chromium keeps the page shown, visible and focused, so these three window
  // departures are environment events.
  await type(tags, "window");
  await expect.element(save()).toBeEnabled();
  const pagehideRevision = port().scope.getDraftRevision();
  window.dispatchEvent(new Event("pagehide"));
  await revisedAfter(pagehideRevision);
  await expect.element(save()).toBeDisabled();
  expect(port().scope.hasAnyDraft()).toBe(false);
  await type(tags, "window blur");
  await expect.element(save()).toBeEnabled();
  const windowRevision = port().scope.getDraftRevision();
  window.dispatchEvent(new Event("blur"));
  await revisedAfter(windowRevision);
  await expect.element(save()).toBeDisabled();
  expect(port().scope.hasAnyDraft()).toBe(false);
  await type(tags, "hidden");
  await expect.element(save()).toBeEnabled();
  const hiddenRevision = port().scope.getDraftRevision();
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
  await revisedAfter(hiddenRevision);
  await expect.element(save()).toBeDisabled();
  expect(port().scope.hasAnyDraft()).toBe(false);
  expect(port().form.store.get().values).toBe(values);
});
it("retires TagInput drafts on native/equal semantic reset and current binding replacement", async () => {
  await mount("tags");
  const tags = primary.getByRole("textbox", { name: "Tags" });
  await type(tags, "native");
  await expect.element(save()).toBeEnabled();
  const nativeRevision = port().scope.getDraftRevision();
  port().form.reset();
  await revisedAfter(nativeRevision);
  await expect.element(save()).toBeDisabled();
  expect(port().scope.hasAnyDraft()).toBe(false);
  await type(tags, "semantic");
  await expect.element(save()).toBeEnabled();
  const semanticRevision = port().scope.getDraftRevision();
  await userEvent.click(primary.getByRole("button", { name: "Reset" }));
  await revisedAfter(semanticRevision);
  await expect.element(save()).toBeDisabled();
  expect(port().scope.hasAnyDraft()).toBe(false);
  await type(tags, "retire");
  await expect.element(save()).toBeEnabled();
  const revision = port().scope.getDraftRevision();
  await mount("tags", "replacement");
  await revisedAfter(revision);
  await expect.element(save()).toBeDisabled();
  expect(port().scope.hasAnyDraft()).toBe(false);
});
it("notifies TimePicker popup-only missing-unit edits and semantic retirement", async () => {
  await mount("time");
  const values = port().form.store.get().values;
  await userEvent.click(page.getByRole("button", { name: "Open time picker" }));
  await userEvent.click(page.getByRole("button", { name: "Hour 09" }));
  await expect.element(save()).toBeEnabled();
  expect(port().scope.hasAnyDraft()).toBe(true);
  const revision = port().scope.getDraftRevision();
  await userEvent.click(page.getByRole("button", { name: "Hour 10" }));
  await revisedAfter(revision);
  expect(port().form.store.get().values).toBe(values);
  await userEvent.click(primary.getByRole("button", { name: "Reset" }));
  await expect.element(save()).toBeDisabled();
  expect(port().scope.hasAnyDraft()).toBe(false);
});
it("notifies date-only and range draft-to-draft edits while keeping native values unchanged", async () => {
  const cases = [
    { kind: "date", label: /^Day$/ },
    { kind: "range", label: /Start date/ },
  ] as const;
  expect(cases).toHaveLength(2);
  for (const { kind, label } of cases) {
    await mount(kind);
    const field = primary.getByRole("textbox", { name: label });
    const values = port().form.store.get().values;
    await type(field, "invalid");
    await expect.element(save()).toBeEnabled();
    const revision = port().scope.getDraftRevision();
    await type(field, "still invalid");
    await revisedAfter(revision);
    expect(port().form.store.get().values).toBe(values);
    expect(port().scope.hasAnyDraft()).toBe(true);
    await userEvent.click(primary.getByRole("button", { name: "Reset" }));
    await expect.element(save()).toBeDisabled();
    expect(port().scope.hasAnyDraft()).toBe(false);
  }
});
it("notifies quiet DateTime popup staging and accepted Escape without any DOM input event", async () => {
  await mount("date-time");
  const values = port().form.store.get().values;
  await userEvent.click(page.getByRole("button", { name: "Open calendar" }));
  await userEvent.click(page.getByRole("button", { name: "Hour 11" }));
  await expect.element(save()).toBeEnabled();
  expect(port().scope.hasAnyDraft()).toBe(true);
  const revision = port().scope.getDraftRevision();
  await userEvent.click(page.getByRole("button", { name: "Hour 12" }));
  await revisedAfter(revision);
  expect(port().form.store.get().values).toBe(values);
  await userEvent.keyboard("{Escape}");
  await expect.element(save()).toBeDisabled();
  expect(port().scope.hasAnyDraft()).toBe(false);
  expect(port().form.store.get().values).toBe(values);
});
