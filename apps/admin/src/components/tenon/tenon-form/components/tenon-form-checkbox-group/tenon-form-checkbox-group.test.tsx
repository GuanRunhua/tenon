// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { LazyMotion, domMax } from "motion/react";
import { act, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";
import { TenonFormConfigProvider } from "../tenon-form-config-provider/tenon-form-config-provider.tsx";
import {
  checkCheckboxGroupOptions,
  checkCheckboxGroupBounds,
  getCheckboxCountFailure,
} from "./tenon-form-checkbox-group.tsx";

type Value = readonly (string | number | boolean)[] | null | undefined;
type Option = { value: string | number | boolean; label: ReactNode; disabled?: boolean };
type Config = {
  min?: number;
  max?: number;
  options: readonly Option[];
  hidden?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  showSelectAll?: boolean;
  allowClear?: boolean;
  orientation?: "horizontal" | "vertical";
  providerOrientation?: "horizontal" | "vertical";
  formOrientation?: "horizontal" | "vertical";
  business?: "sync" | "schema" | "async" | "fieldAsync";
  customReadonly?: boolean;
};
const initial: Config = {
  options: [
    { value: "a", label: "Alpha" },
    { value: "b", label: <strong>Beta</strong> },
    { value: "c", label: "Gamma" },
    { value: "d", label: "Disabled", disabled: true },
  ],
  showSelectAll: true,
  allowClear: true,
};
const defaults: { values: Value; other: string } = { values: undefined, other: "unrelated" };
const i18n = createI18n();
const changed = vi.fn<(value: Value) => void>(),
  blurred = vi.fn<() => void>(),
  submitted = vi.fn<(props: unknown) => void>();
let root: ReturnType<typeof createRoot> | undefined;
let setConfig: (patch: Partial<Config>) => void;
let getValue: () => Value;
let setValue: (value: Value) => void;
let getErrors: () => unknown;
let replaceError: (error: unknown) => void;
let isTouched: () => boolean;
let direct: () => Promise<void>;
let reset: () => void;
let release: (() => void) | undefined;
// Exercise the mounted native member through its public behavior.
function Harness() {
  const [state, update] = useState(initial);
  const form = useForm({
    defaultValues: defaults,
    onSubmit: submitted,
    validators: {
      onSubmitAsync: async () => {
        if (state.business === "async") {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
      },
    },
  });
  useEffect(() => {
    setConfig = (patch) => update((old) => ({ ...old, ...patch }));
    getValue = () => form.state.values.values;
    setValue = (value) => form.setFieldValue("values", value);
    getErrors = () => form.getFieldMeta("values")?.errorMap;
    replaceError = (error) =>
      form.setFieldMeta("values", (meta) => ({
        ...meta,
        errorMap: { ...meta.errorMap, onSubmit: error },
      }));
    isTouched = () => form.getFieldMeta("values")?.isTouched ?? false;
    direct = () => form.handleSubmit();
    reset = () => form.reset();
  }, [form]);
  const { TenonFormCheckboxGroup } = useTenonFormFields(form);
  return (
    <I18nextProvider i18n={i18n}>
      <LazyMotion features={domMax} strict>
        <TenonFormConfigProvider checkboxGroup={{ orientation: state.providerOrientation }}>
          <TenonForm form={form} checkboxGroup={{ orientation: state.formOrientation }}>
            {state.business === "schema" ? (
              <TenonFormCheckboxGroup
                name="values"
                label="Methods"
                description="Choose delivery methods"
                options={state.options}
                minSelected={state.min}
                maxSelected={state.max}
                showSelectAll={state.showSelectAll}
                allowClear={state.allowClear}
                hidden={state.hidden}
                readOnly={state.readOnly}
                disabled={state.disabled}
                orientation={state.orientation}
                renderReadOnly={
                  state.customReadonly
                    ? ({ value }) => <p data-custom="">{JSON.stringify(value)}</p>
                    : undefined
                }
                validators={{
                  onSubmit: z
                    .array(z.union([z.string(), z.number(), z.boolean()]))
                    .refine(() => false, "schema-business"),
                }}
                listeners={{
                  onChange: ({ value }) => changed(value),
                  onBlur: blurred,
                }}
              />
            ) : (
              <TenonFormCheckboxGroup
                name="values"
                label="Methods"
                description="Choose delivery methods"
                options={state.options}
                minSelected={state.min}
                maxSelected={state.max}
                showSelectAll={state.showSelectAll}
                allowClear={state.allowClear}
                hidden={state.hidden}
                readOnly={state.readOnly}
                disabled={state.disabled}
                orientation={state.orientation}
                renderReadOnly={
                  state.customReadonly
                    ? ({ value }) => <p data-custom="">{JSON.stringify(value)}</p>
                    : undefined
                }
                validators={{
                  onSubmitAsync:
                    state.business === "fieldAsync"
                      ? async () => {
                          await new Promise((resolve) => setTimeout(resolve, 2));
                          return "async-business";
                        }
                      : undefined,
                  onSubmit: () => (state.business === "sync" ? "sync-business" : undefined),
                }}
                listeners={{
                  onChange: ({ value }) => changed(value),
                  onBlur: blurred,
                }}
              />
            )}
            <button type="submit">Submit</button>
            <button type="button" data-outside="">
              Outside
            </button>
          </TenonForm>
        </TenonFormConfigProvider>
      </LazyMotion>
    </I18nextProvider>
  );
}
// Exercise the mounted native member through its public behavior.
async function render(patch: Partial<Config> = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(<Harness />));
  await change(patch);
}
// Exercise the mounted native member through its public behavior.
async function change(patch: Partial<Config>) {
  await act(async () => setConfig(patch));
}
// Exercise the mounted native member through its public behavior.
async function seed(value: Value) {
  await act(async () => setValue(value));
  changed.mockClear();
}
// Exercise the mounted native member through its public behavior.
function checkbox(label: string) {
  const node = [...document.querySelectorAll<HTMLElement>('[role="checkbox"]')].find(
    (node) =>
      node.getAttribute("aria-label") === label || node.parentElement?.textContent === label,
  );
  if (!node) {
    throw new Error(`missing ${label}`);
  }
  return node;
}
// Exercise the mounted native member through its public behavior.
function clear() {
  const node = [...document.querySelectorAll("button")].find(
    (node) => node.textContent === "Clear",
  );
  if (!node) {
    throw new Error("missing clear");
  }
  return node;
}
// Exercise the mounted native member through its public behavior.
async function click(node: HTMLElement) {
  await act(async () => node.click());
}
// Exercise the mounted native member through its public behavior.
async function submit() {
  await act(async () => direct());
}
// Exercise the mounted native member through its public behavior.
async function domSubmit() {
  await act(async () => {
    document
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}
// Lets native validation and the failed submit's focus run until the assertion holds.
async function settle(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
  changed.mockClear();
  blurred.mockClear();
  submitted.mockClear();
  release = undefined;
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
it("bulk coverage ignores retained values and duplicates, and writes complete arrays once", async () => {
  await render();
  await seed(["legacy", "a", "a", "d"]);
  expect(checkbox("Select all").getAttribute("aria-checked")).toBe("mixed");
  await click(checkbox("Select all"));
  expect(getValue()).toStrictEqual(["legacy", "a", "a", "d", "b", "c"]);
  expect(changed).toHaveBeenCalledTimes(1);
  expect(checkbox("Select all").getAttribute("aria-checked")).toBe("true");
  await click(checkbox("Select all"));
  expect(getValue()).toStrictEqual(["legacy", "d"]);
  expect(changed).toHaveBeenCalledTimes(2);
  await click(checkbox("Select all"));
  expect(getValue()).toStrictEqual(["legacy", "d", "a", "b", "c"]);
});
it("keeps semantic enabled scope when unchecked controls are quota-disabled", async () => {
  await render({ max: 2 });
  await seed(["a", "b"]);
  expect(checkbox("Gamma").hasAttribute("data-disabled")).toBe(true);
  expect(checkbox("Select all").getAttribute("aria-checked")).toBe("mixed");
  expect(checkbox("Select all").hasAttribute("data-disabled")).toBe(true);
  await click(checkbox("Select all"));
  expect(changed).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain("Select all would exceed");
  await click(checkbox("Alpha"));
  expect(getValue()).toStrictEqual(["b"]);
  expect(checkbox("Gamma").hasAttribute("data-disabled")).toBe(false);
});
it("bulk maximum projects all retained distinct values atomically", async () => {
  await render({ max: 3 });
  await seed(["legacy", "legacy", "d"]);
  await click(checkbox("Select all"));
  expect(getValue()).toStrictEqual(["legacy", "legacy", "d"]);
  expect(changed).not.toHaveBeenCalled();
  await change({ max: 5 });
  await click(checkbox("Select all"));
  expect(getValue()).toStrictEqual(["legacy", "legacy", "d", "a", "b", "c"]);
  expect(changed).toHaveBeenCalledTimes(1);
  await change({ max: 1 });
  expect(checkbox("Select all").getAttribute("aria-checked")).toBe("true");
  expect(checkbox("Select all").hasAttribute("data-disabled")).toBe(false);
  await click(checkbox("Select all"));
  expect(getValue()).toStrictEqual(["legacy", "legacy", "d"]);
});
it("preserves values through option reorder/removal/disable without synthetic writes", async () => {
  await render();
  await seed(["a", "b", "legacy", "a"]);
  await change({
    options: [
      { value: "b", label: "Beta", disabled: true },
      { value: "a", label: "Alpha" },
    ],
  });
  expect(getValue()).toStrictEqual(["a", "b", "legacy", "a"]);
  expect(changed).not.toHaveBeenCalled();
  await click(checkbox("Alpha"));
  expect(getValue()).toStrictEqual(["b", "legacy"]);
  await change({ options: [] });
  expect(document.body.textContent).toContain("No options");
  expect(document.body.textContent).toContain("legacy");
  expect(clear().disabled).toBe(false);
});
it("clear is an independent one-write action and minimum validates instead of preventing it", async () => {
  await render({ min: 1 });
  expect(clear().type).toBe("button");
  expect(clear().disabled).toBe(true);
  await seed(["d", "legacy", "a", "a"]);
  await click(clear());
  expect(getValue()).toStrictEqual([]);
  expect(changed).toHaveBeenCalledTimes(1);
  await submit();
  expect(submitted).not.toHaveBeenCalled();
  expect(JSON.stringify(getErrors())).toContain("at least 1");
  await click(checkbox("Alpha"));
  expect(JSON.stringify(getErrors())).not.toContain("at least 1");
  await submit();
  expect(submitted).toHaveBeenCalledTimes(1);
});
it("max zero forbids additions but preserves and reports external excess", async () => {
  await render({ max: 0 });
  await click(checkbox("Alpha"));
  expect(getValue()).toBeUndefined();
  await seed(["legacy", "legacy"]);
  expect(getValue()).toStrictEqual(["legacy", "legacy"]);
  await submit();
  expect(submitted).not.toHaveBeenCalled();
  expect(JSON.stringify(getErrors())).toContain("no more than 0");
  await click(clear());
  await submit();
  expect(submitted).toHaveBeenCalledTimes(1);
});
it.each(["hidden", "readOnly", "disabled"])(
  "registered %s keeps current bounds and caller business validation",
  async (flag) => {
    await render({ max: 3, business: "sync" });
    await seed(["a", "b"]);
    await submit();
    await change({ max: 1, [flag]: true });
    await submit();
    expect(JSON.stringify(getErrors())).toContain("no more than 1");
    expect(JSON.stringify(getErrors())).toContain("sync-business");
    expect(submitted).not.toHaveBeenCalled();
    await change({ max: 3 });
    expect(JSON.stringify(getErrors())).not.toContain("no more than 1");
    expect(JSON.stringify(getErrors())).toContain("sync-business");
  },
);
it.each(["sync", "schema"])("retains %s business failure when count resolves", async (business) => {
  if (business !== "sync" && business !== "schema") {
    throw new Error("fixture");
  }
  await render({ min: 0, business });
  await seed(["a"]);
  await submit();
  await change({ min: 2 });
  expect(JSON.stringify(getErrors())).toContain(`${business}-business`);
  await change({ min: 0 });
  expect(JSON.stringify(getErrors())).not.toContain("at least 2");
  expect(JSON.stringify(getErrors())).toContain(`${business}-business`);
  await act(async () => replaceError("newer-business"));
  await change({ min: 1 });
  expect(JSON.stringify(getErrors())).toContain("newer-business");
});
it("does not show initial redness, and prop changes never touch or rewrite the model", async () => {
  await render({ min: 1 });
  expect(isTouched()).toBe(false);
  expect(document.querySelector('[aria-invalid="true"]')).toBeNull();
  await change({ min: 2 });
  expect(isTouched()).toBe(false);
  expect(getValue()).toBeUndefined();
  expect(changed).not.toHaveBeenCalled();
});
it("late form async validation observes current values and bounds in direct submission", async () => {
  await render({ business: "async", max: 4 });
  await seed(["a", "b"]);
  let pending: Promise<void> | undefined;
  await act(async () => {
    pending = direct();
  });
  // The form's async validator starts on a native timer.
  await settle(() => expect(release).toBeTypeOf("function"));
  await change({ max: 1 });
  await act(async () => {
    release?.();
    await pending;
  });
  expect(submitted).not.toHaveBeenCalled();
  expect(JSON.stringify(getErrors())).toContain("no more than 1");
});
it("readonly keeps original React labels once, raw unmatched falsy values, duplicate feedback and custom raw model", async () => {
  await render({ readOnly: true });
  await seed(["b", "b", 0, false, "", "a"]);
  expect(document.querySelector("[data-readonly-values] strong")?.textContent).toBe("Beta");
  expect(document.querySelectorAll("[data-readonly-values] strong")).toHaveLength(1);
  expect(document.body.textContent).toContain(i18n.t("form.unmatchedSelection", { value: "0" }));
  expect(document.body.textContent).toContain(
    i18n.t("form.unmatchedSelection", { value: "false" }),
  );
  expect(document.body.textContent).toContain(i18n.t("form.unmatchedSelection", { value: '""' }));
  expect(document.querySelector("[data-duplicates]")).not.toBeNull();
  expect(document.querySelector("[data-actions]")).toBeNull();
  await change({ customReadonly: true });
  expect(document.querySelector("[data-custom]")?.textContent).toBe('["b","b",0,false,"","a"]');
});
it("one named group has unique item IDs, common description and whole-composite blur", async () => {
  await render();
  const group = document.querySelector("[data-form-composite]");
  if (!(group instanceof HTMLElement)) {
    throw new Error("group");
  }
  const ids = [...group.querySelectorAll("[id]")].map((node) => node.id);
  expect(new Set(ids).size).toBe(ids.length);
  const label = document.getElementById(group.getAttribute("aria-labelledby") ?? "");
  if (!(label instanceof HTMLElement)) {
    throw new Error("label");
  }
  await click(label);
  expect(document.activeElement).toBe(checkbox("Alpha"));
  expect(getValue()).toBeUndefined();
  await act(async () => {
    checkbox("Beta").focus();
    clear().focus();
  });
  expect(blurred).not.toHaveBeenCalled();
  const outside = document.querySelector("[data-outside]");
  if (!(outside instanceof HTMLElement)) {
    throw new Error("outside");
  }
  await act(async () => outside.focus());
  expect(blurred).toHaveBeenCalledTimes(1);
  expect(checkbox("Alpha").getAttribute("aria-describedby")).toContain(group.id + "-status");
});
it("submit error focus prefers an option, then group action, then container", async () => {
  await render({ min: 1 });
  await domSubmit();
  await settle(() => expect(document.activeElement).toBe(checkbox("Alpha")));
  await change({ options: [], showSelectAll: false });
  await seed(["legacy"]);
  await change({ min: 2 });
  await domSubmit();
  await settle(() => expect(document.activeElement).toBe(clear()));
  await change({ allowClear: false });
  await domSubmit();
  await settle(() =>
    expect(document.activeElement).toBe(document.querySelector("[data-form-composite]")),
  );
});
it("empty and all-disabled scopes are unchecked and nonoperable", async () => {
  await render({ options: [] });
  expect(checkbox("Select all").getAttribute("aria-checked")).toBe("false");
  expect(checkbox("Select all").hasAttribute("data-disabled")).toBe(true);
  await change({ options: [{ value: "d", label: "Disabled", disabled: true }] });
  await seed(["d"]);
  expect(checkbox("Select all").getAttribute("aria-checked")).toBe("false");
  expect(checkbox("Select all").hasAttribute("data-disabled")).toBe(true);
  expect(checkbox("Disabled").getAttribute("aria-checked")).toBe("true");
});
it("rejects duplicate/nonfinite option config and invalid bounds explicitly; default errors are bilingual", async () => {
  await i18n.loadLanguages("zh-CN");
  expect(() =>
    checkCheckboxGroupOptions([
      { value: 0, label: "zero" },
      { value: -0, label: "negative zero" },
    ]),
  ).toThrow(/Checkbox group/);
  expect(() => checkCheckboxGroupOptions([{ value: NaN, label: "bad" }])).toThrow(/Checkbox group/);
  expect(() => checkCheckboxGroupOptions([{ value: Infinity, label: "bad" }])).toThrow(
    /Checkbox group/,
  );
  expect(() =>
    checkCheckboxGroupOptions<string | number>([
      { value: 1, label: "one" },
      { value: "1", label: "string" },
    ]),
  ).not.toThrow();
  for (const bad of [-1, 1.2, NaN, Infinity]) {
    expect(() => checkCheckboxGroupBounds(bad)).toThrow(/Checkbox group/);
  }
  expect(() => checkCheckboxGroupBounds(2, 1)).toThrow(/Checkbox group/);
  expect(() => checkCheckboxGroupBounds(0, 0)).not.toThrow();
  expect(getCheckboxCountFailure([], 1, 2, i18n.getFixedT("zh-CN", "common"))).toContain("至少");
  expect(
    getCheckboxCountFailure([0, false, "", 1, "1", 1], 0, 4, i18n.getFixedT("en", "common")),
  ).toContain("no more than 4");
});

it("Provider/Form/field orientation merges leaves and explicit undefined inherits", async () => {
  await render();
  const orientation = () =>
    document.querySelector("[data-form-composite]")?.getAttribute("data-orientation");
  expect(orientation()).toBe("vertical");
  await change({ providerOrientation: "horizontal" });
  expect(orientation()).toBe("horizontal");
  await change({ formOrientation: "vertical" });
  expect(orientation()).toBe("vertical");
  await change({ orientation: "horizontal" });
  expect(orientation()).toBe("horizontal");
  await change({ orientation: undefined });
  expect(orientation()).toBe("vertical");
  await change({ formOrientation: undefined });
  expect(orientation()).toBe("horizontal");
  expect(document.querySelector("form")?.hasAttribute("checkboxGroup")).toBe(false);
  expect(getValue()).toBeUndefined();
  expect(changed).not.toHaveBeenCalled();
});
it("native async field business failure survives a count constraint roundtrip", async () => {
  await render({ business: "fieldAsync", max: 3 });
  await seed(["a", "b"]);
  await submit();
  expect(JSON.stringify(getErrors())).toContain("async-business");
  await change({ max: 1 });
  expect(JSON.stringify(getErrors())).toContain("no more than 1");
  expect(JSON.stringify(getErrors())).toContain("async-business");
  await change({ max: 3 });
  expect(JSON.stringify(getErrors())).not.toContain("no more than 1");
  expect(JSON.stringify(getErrors())).toContain("async-business");
});

it("readonly count errors focus the rendered static group, hidden errors use the native summary", async () => {
  await render({ readOnly: true, min: 1 });
  await domSubmit();
  await settle(() =>
    expect(document.activeElement?.getAttribute("class")).toContain("tenon-form-read-only"),
  );
  await change({ hidden: true });
  await domSubmit();
  await settle(() =>
    expect(document.activeElement?.getAttribute("data-slot")).toBe("form-summary"),
  );
  expect(document.querySelector("[data-form-composite]")).toBeNull();
});
it("disabled field retains nonoperable actions and error focus falls back to the group", async () => {
  await render({ disabled: true, min: 2 });
  await seed(["a"]);
  expect(clear().disabled).toBe(true);
  await click(checkbox("Alpha"));
  expect(getValue()).toStrictEqual(["a"]);
  await domSubmit();
  await settle(() =>
    expect(document.activeElement).toBe(document.querySelector("[data-form-composite]")),
  );
});

it("blur before first submit activates count errors; correction and current bounds reevaluate without writes", async () => {
  await render({ min: 1 });
  expect(isTouched()).toBe(false);
  expect(JSON.stringify(getErrors())).not.toContain("at least 1");
  const outside = document.querySelector("[data-outside]");
  if (!(outside instanceof HTMLElement)) {
    throw new Error("outside");
  }
  await act(async () => {
    checkbox("Alpha").focus();
    outside.focus();
  });
  expect(isTouched()).toBe(true);
  expect(JSON.stringify(getErrors())).toContain("at least 1");
  expect(getValue()).toBeUndefined();
  expect(changed).not.toHaveBeenCalled();
  await click(checkbox("Alpha"));
  expect(JSON.stringify(getErrors())).not.toContain("at least 1");
  changed.mockClear();
  await change({ min: 2 });
  expect(JSON.stringify(getErrors())).toContain("at least 2");
  expect(changed).not.toHaveBeenCalled();
  expect(getValue()).toStrictEqual(["a"]);
  await change({ min: 0 });
  expect(JSON.stringify(getErrors())).not.toContain("at least 2");
  await act(async () => reset());
  expect(getValue()).toBeUndefined();
  expect(isTouched()).toBe(false);
  expect(document.querySelector('[aria-invalid="true"]')).toBeNull();
});

it("unknown, disabled and duplicate feedback adds no membership or dedup submission rule", async () => {
  await render();
  await seed(["legacy", "a", "a", "d"]);
  await submit();
  expect(submitted).toHaveBeenCalledTimes(1);
  expect(getValue()).toStrictEqual(["legacy", "a", "a", "d"]);
  expect(changed).not.toHaveBeenCalled();
});

it("keeps native item focus through selection and moves an emptied Clear to the first operable option", async () => {
  await render();
  await seed(["a"]);
  await act(async () => checkbox("Alpha").focus());
  await click(checkbox("Alpha"));
  expect(document.activeElement).toBe(checkbox("Alpha"));
  await seed(["a"]);
  await act(async () => clear().focus());
  await click(clear());
  expect(getValue()).toStrictEqual([]);
  expect(document.activeElement).toBe(checkbox("Alpha"));
});

it("uses the programmatic container after focused Clear empties a zero-limit group", async () => {
  await render({ max: 0 });
  await seed(["legacy"]);
  await act(async () => clear().focus());
  await click(clear());
  expect(document.activeElement).toBe(document.querySelector("[data-form-composite]"));
  expect(document.body.textContent).toContain("No selections are allowed");
  expect(document.body.textContent).not.toContain("choose another");
});
