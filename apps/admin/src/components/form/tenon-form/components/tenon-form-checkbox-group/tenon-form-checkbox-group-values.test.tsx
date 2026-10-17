// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { LazyMotion, domMax } from "motion/react";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";

type Value = readonly (string | number | boolean)[] | null | undefined;
const defaults: { values: Value; unrelated: string } = { values: undefined, unrelated: "kept" };
const options = [
  { value: 0, label: "Zero" },
  { value: false, label: "False" },
  { value: "", label: "Empty" },
  { value: 1, label: "Number one" },
  { value: "1", label: "String one" },
  { value: "disabled", label: "Disabled", disabled: true },
];
const i18n = createI18n();
const changed = vi.fn<(value: Value) => void>();
let root: ReturnType<typeof createRoot> | undefined;
let getValue: () => Value;
let setValue: (value: Value) => void;
let reset: () => void;
let registrations: () => number;
// Exercise the mounted native member through its public behavior.
function Harness() {
  const form = useForm({ defaultValues: defaults });
  useEffect(() => {
    getValue = () => form.state.values.values;
    setValue = (value) => form.setFieldValue("values", value);
    reset = () => form.reset();
    registrations = () => Object.values(form.fieldInfo).filter((info) => info?.instance).length;
  }, [form]);
  const { TenonFormCheckboxGroup } = useTenonFormFields(form);
  return (
    <I18nextProvider i18n={i18n}>
      <LazyMotion features={domMax} strict>
        <TenonForm form={form}>
          <TenonFormCheckboxGroup
            name="values"
            label="Values"
            options={options}
            allowClear
            listeners={{ onChange: ({ value }) => changed(value) }}
          />
        </TenonForm>
      </LazyMotion>
    </I18nextProvider>
  );
}
// Exercise the mounted native member through its public behavior.
async function render() {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(<Harness />));
}
// Exercise the mounted native member through its public behavior.
function item(label: string) {
  const element = [...document.querySelectorAll('[role="checkbox"]')].find(
    (entry) => entry.parentElement?.textContent === label,
  );
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Missing checkbox ${label}`);
  }
  return element;
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
  changed.mockClear();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
it("preserves absent model and registers one native complete field", async () => {
  const errors = vi.spyOn(console, "error");
  await render();
  expect(getValue()).toBeUndefined();
  expect(changed).not.toHaveBeenCalled();
  expect(registrations()).toBe(1);
  expect(document.querySelectorAll('[aria-checked="true"]')).toHaveLength(0);
  expect(errors.mock.calls.flat().join(" ")).not.toMatch(/uncontrolled|controlled/);
});
it.each([
  [0, "Zero"],
  [false, "False"],
  ["", "Empty"],
  [1, "Number one"],
  ["1", "String one"],
])("writes the original primitive %j exactly once", async (value, label) => {
  await render();
  await act(async () => item(String(label)).click());
  expect(getValue()).toEqual([value]);
  expect(changed).toHaveBeenCalledTimes(1);
  expect(changed).toHaveBeenCalledWith([value]);
  await act(async () => item(String(label)).click());
  expect(getValue()).toEqual([]);
});
it("retains typed identity and insertion order", async () => {
  await render();
  await act(async () => {
    item("Number one").click();
  });
  await act(async () => {
    item("String one").click();
  });
  await act(async () => {
    item("Number one").click();
  });
  await act(async () => {
    item("Number one").click();
  });
  expect(getValue()).toEqual(["1", 1]);
});
it("removes every operated duplicate while preserving unknown/disabled entries", async () => {
  await render();
  await act(async () => setValue([0, "legacy", 0, "disabled", false, false]));
  changed.mockClear();
  await act(async () => item("Zero").click());
  expect(getValue()).toEqual(["legacy", "disabled", false, false]);
  expect(changed).toHaveBeenCalledTimes(1);
  await act(async () => item("Disabled").click());
  expect(getValue()).toEqual(["legacy", "disabled", false, false]);
});
it("keeps declared null until an actual edit and restores declared undefined on native reset", async () => {
  await render();
  await act(async () => setValue(null));
  expect(getValue()).toBeNull();
  changed.mockClear();
  await act(async () => item("Zero").click());
  expect(getValue()).toEqual([0]);
  await act(async () => reset());
  expect(getValue()).toBeUndefined();
  expect(changed).toHaveBeenCalledTimes(1);
});
it("explicit whole clear removes retained categories in one update", async () => {
  await render();
  await act(async () => setValue(["legacy", "disabled", 0, 0]));
  changed.mockClear();
  const clear = [...document.querySelectorAll("button")].find(
    (button) => button.textContent === "Clear",
  );
  if (!clear) {
    throw new Error("Missing clear");
  }
  await act(async () => clear.click());
  expect(getValue()).toEqual([]);
  expect(changed).toHaveBeenCalledTimes(1);
});
