import { useForm } from "@tanstack/react-form";
import { LazyMotion, domMax } from "motion/react";
import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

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
let getValue: () => Value;
let setValue: (value: Value) => void;
let reset: () => void;
let registrations: () => number;

beforeEach(() => {
  changed.mockClear();
});

// One checkbox group in a native form, read and written through the form's public API.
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

function item(label: string) {
  return page.getByRole("checkbox", { name: label, exact: true });
}

it("preserves absent model and registers one native complete field", async () => {
  const errors = vi.spyOn(console, "error");
  await render(<Harness />);
  await expect.element(item("Zero")).toBeVisible();
  expect(getValue()).toBeUndefined();
  expect(changed).not.toHaveBeenCalled();
  expect(registrations()).toBe(1);
  expect(page.getByRole("checkbox", { checked: true }).elements()).toHaveLength(0);
  expect(errors.mock.calls.flat().join(" ")).not.toMatch(/uncontrolled|controlled/);
});

it.each([
  [0, "Zero"],
  [false, "False"],
  ["", "Empty"],
  [1, "Number one"],
  ["1", "String one"],
])("writes the original primitive %j exactly once", async (value, label) => {
  await render(<Harness />);
  await userEvent.click(item(label));
  await expect.element(item(label)).toBeChecked();
  expect(getValue()).toStrictEqual([value]);
  expect(changed).toHaveBeenCalledTimes(1);
  expect(changed).toHaveBeenCalledWith([value]);
  await userEvent.click(item(label));
  await expect.element(item(label)).not.toBeChecked();
  expect(getValue()).toStrictEqual([]);
});

it("retains typed identity and insertion order", async () => {
  await render(<Harness />);
  await userEvent.click(item("Number one"));
  await userEvent.click(item("String one"));
  await userEvent.click(item("Number one"));
  await userEvent.click(item("Number one"));
  await expect.element(item("Number one")).toBeChecked();
  expect(getValue()).toStrictEqual(["1", 1]);
});

it("removes every operated duplicate while preserving unknown/disabled entries", async () => {
  await render(<Harness />);
  setValue([0, "legacy", 0, "disabled", false, false]);
  await expect.element(item("Zero")).toBeChecked();
  changed.mockClear();
  await userEvent.click(item("Zero"));
  await expect.element(item("Zero")).not.toBeChecked();
  expect(getValue()).toStrictEqual(["legacy", "disabled", false, false]);
  expect(changed).toHaveBeenCalledTimes(1);
  // A disabled option ignores the press; forcing skips the wait for it to become enabled.
  await expect.element(item("Disabled")).toBeDisabled();
  await userEvent.click(item("Disabled"), { force: true });
  expect(getValue()).toStrictEqual(["legacy", "disabled", false, false]);
  expect(changed).toHaveBeenCalledTimes(1);
});

it("keeps declared null until an actual edit and restores declared undefined on native reset", async () => {
  await render(<Harness />);
  setValue(null);
  expect(getValue()).toBeNull();
  changed.mockClear();
  await userEvent.click(item("Zero"));
  await expect.element(item("Zero")).toBeChecked();
  expect(getValue()).toStrictEqual([0]);
  reset();
  await expect.element(item("Zero")).not.toBeChecked();
  expect(getValue()).toBeUndefined();
  expect(changed).toHaveBeenCalledTimes(1);
});

it("explicit whole clear removes retained categories in one update", async () => {
  await render(<Harness />);
  setValue(["legacy", "disabled", 0, 0]);
  await expect.element(item("Zero")).toBeChecked();
  changed.mockClear();
  await userEvent.click(page.getByRole("button", { name: "Clear selection" }));
  await expect.element(item("Zero")).not.toBeChecked();
  expect(getValue()).toStrictEqual([]);
  expect(changed).toHaveBeenCalledTimes(1);
});
