import { useForm } from "@tanstack/react-form";
import { domMax, LazyMotion } from "motion/react";
import { createRef, useEffect } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import type { TenonFormConfig } from "../../hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";
import type { TenonFormRadioGroupOption } from "../../types/tenon-form-fields.types.ts";
import { TenonFormConfigProvider } from "../tenon-form-config-provider/tenon-form-config-provider.tsx";
import { checkRadioOptions } from "./tenon-form-radio-group.tsx";

type Value = string | number | boolean | null | undefined;
type Model = { choice: Value; untouched: string };
const defaults: Model = { choice: undefined, untouched: "kept" };
const defaultOptions: readonly TenonFormRadioGroupOption<NonNullable<Value>>[] = [
  { value: 0, label: "Zero" },
  { value: false, label: <b>False label</b> },
  { value: "", label: "Empty string" },
  { value: 1, label: "Number one" },
  { value: "1", label: "String one" },
  { value: "blocked", label: "Blocked" },
];
let setValue: (value: Value) => void;
let getValue: () => Value;
let reset: () => void;
let submit: () => Promise<void>;
let getMeta: () => unknown;
let registrationCount: () => number;
const i18n = createI18n();
const changed = vi.fn<(value: Value) => void>();
const blurred = vi.fn<() => void>();
const submitted = vi.fn<(model: Model) => void>();
const slotChanged = vi.fn<(value: Value) => void>();
const controlRef = createRef<HTMLDivElement>();
const inputRef = createRef<HTMLInputElement>();
let cancelChange = false;
let screen: RenderResult | undefined;
function Harness({
  options = defaultOptions,
  optionStyle,
  readOnly = false,
  disabled = false,
  hidden = false,
  required = false,
  renderReadOnly,
  providerConfig = {},
  formConfig = {},
}: {
  options?: readonly TenonFormRadioGroupOption<NonNullable<Value>>[];
  optionStyle?: "radio" | "segment";
  providerConfig?: TenonFormConfig;
  formConfig?: TenonFormConfig;
  readOnly?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  required?: boolean;
  renderReadOnly?: (binding: { value: Value; name: "choice" }) => ReactNode;
}) {
  const form = useForm({ defaultValues: defaults, onSubmit: ({ value }) => submitted(value) });
  useEffect(() => {
    setValue = (value) => form.setFieldValue("choice", value);
    getValue = () => form.state.values.choice;
    reset = () => form.reset();
    submit = () => form.handleSubmit();
    getMeta = () => form.getFieldMeta("choice");
    registrationCount = () =>
      Object.values(form.fieldInfo).filter((field) => field?.instance).length;
  }, [form]);
  const { TenonFormRadioGroup } = useTenonFormFields(form);
  return (
    <I18nextProvider i18n={i18n}>
      <LazyMotion features={domMax} strict>
        <TenonFormConfigProvider {...providerConfig}>
          <TenonForm form={form} layout="vertical" {...formConfig}>
            <TenonFormRadioGroup
              name="choice"
              label="Choice"
              options={options}
              optionStyle={optionStyle}
              readOnly={readOnly}
              disabled={disabled}
              hidden={hidden}
              required={required}
              allowClear
              description="Choose a method"
              renderReadOnly={renderReadOnly}
              validators={{
                onSubmit: ({ value }) =>
                  value === "blocked" ? "Business rejects blocked" : undefined,
              }}
              listeners={{ onChange: ({ value }) => changed(value), onBlur: () => blurred() }}
              slotProps={{
                control: {
                  ref: controlRef,
                  inputRef,
                  onValueChange: (value, details) => {
                    slotChanged(value);
                    if (cancelChange) {
                      details.cancel();
                    }
                  },
                },
              }}
            />
            <button type="submit">Submit</button>
            <button type="reset">Reset</button>
          </TenonForm>
        </TenonFormConfigProvider>
      </LazyMotion>
    </I18nextProvider>
  );
}
// Mount once per test, then rerender the same form with new props so its state carries over.
async function show(props: Parameters<typeof Harness>[0] = {}) {
  if (screen) {
    await screen.rerender(<Harness {...props} />);
  } else {
    screen = await render(<Harness {...props} />);
  }
}
function radio(name: string) {
  return page.getByRole("radio", { name, exact: true });
}
const clear = page.getByRole("button", { name: "Clear selection", exact: true });
const submitButton = page.getByRole("button", { name: "Submit", exact: true });
// The native radio inputs Base UI renders beside its roles; no locator reaches the hidden inputs.
function checkedInputs() {
  return document.querySelectorAll('input[type="radio"]:checked');
}
beforeEach(() => {
  screen = undefined;
  changed.mockClear();
  blurred.mockClear();
  submitted.mockClear();
  slotChanged.mockClear();
  cancelChange = false;
});
it("preserves declared undefined on mount without selection, change callback or controlled warning", async () => {
  const error = vi.spyOn(console, "error");
  await show();
  await expect.element(radio("Zero")).not.toBeChecked();
  expect(getValue()).toBeUndefined();
  expect(changed).not.toHaveBeenCalled();
  expect(checkedInputs()).toHaveLength(0);
  expect(page.getByRole("radio", { checked: true }).elements()).toHaveLength(0);
  expect(registrationCount()).toBe(1);
  expect(error.mock.calls.flat().join(" ")).not.toMatch(/uncontrolled|controlled/);
});
it.each([0, false, "", 1, "1"])(
  "round trips original primitive %j through native Radio",
  async (value) => {
    await show();
    const option = defaultOptions.find((item) => item.value === value);
    if (!option) {
      throw new Error("Missing fixture option");
    }
    const label = typeof option.label === "string" ? option.label : "False label";
    await userEvent.click(radio(label));
    await expect.element(radio(label)).toBeChecked();
    expect(getValue()).toBe(value);
    expect(changed).toHaveBeenLastCalledWith(value);
    expect(slotChanged).toHaveBeenLastCalledWith(value);
    expect(checkedInputs()).toHaveLength(1);
  },
);
it("maps null and undefined to controlled absence and resets to actual undefined", async () => {
  await show();
  setValue(null);
  await expect.poll(() => getValue()).toBeNull();
  expect(page.getByRole("radio", { checked: true }).elements()).toHaveLength(0);
  expect(checkedInputs()).toHaveLength(0);
  await userEvent.click(radio("Zero"));
  await expect.element(radio("Zero")).toBeChecked();
  reset();
  await expect.element(radio("Zero")).not.toBeChecked();
  expect(getValue()).toBeUndefined();
  expect(checkedInputs()).toHaveLength(0);
});
it("clears with a separate non-submit action, retains focus and never toggles selected radio off", async () => {
  await show();
  await userEvent.click(radio("Zero"));
  await expect.element(radio("Zero")).toBeChecked();
  const before = changed.mock.calls.length;
  await userEvent.click(radio("Zero"));
  await expect.element(radio("Zero")).toBeChecked();
  expect(getValue()).toBe(0);
  expect(changed).toHaveBeenCalledTimes(before);
  // Safari and macOS Firefox do not focus a pressed button; cancelling mousedown's default does the
  // same here, so the focus left on Clear is the component's own.
  const keepFocus = (event: MouseEvent) => event.preventDefault();
  document.addEventListener("mousedown", keepFocus, { capture: true });
  await userEvent.click(clear);
  document.removeEventListener("mousedown", keepFocus, { capture: true });
  await expect.element(radio("Zero")).not.toBeChecked();
  expect(getValue()).toBeNull();
  await expect.element(clear).toHaveFocus();
  expect(submitted).not.toHaveBeenCalled();
  expect(checkedInputs()).toHaveLength(0);
});
it("keeps the raw unmatched model and submits under real Tenon noValidate despite native missing membership", async () => {
  await show({ required: true });
  setValue("legacy");
  await expect.element(page.getByText(/legacy/)).toBeVisible();
  expect(getValue()).toBe("legacy");
  const form = screen?.container.querySelector("form");
  if (!form) {
    throw new Error("Missing form");
  }
  expect(form.noValidate).toBe(true);
  // Retained counterexample: HTML required radios demand membership; Tenon delegates validation.
  expect(form.checkValidity()).toBe(false);
  await userEvent.click(submitButton);
  await expect
    .poll(() => submitted.mock.calls)
    .toStrictEqual([[{ choice: "legacy", untouched: "kept" }]]);
});
it("preserves selected value when options are removed and allows repair", async () => {
  await show();
  await userEvent.click(radio("Number one"));
  await expect.element(radio("Number one")).toBeChecked();
  changed.mockClear();
  await show({ options: defaultOptions.filter((option) => option.value !== 1) });
  await expect.element(radio("Number one")).not.toBeInTheDocument();
  expect(getValue()).toBe(1);
  expect(changed).not.toHaveBeenCalled();
  expect(checkedInputs()).toHaveLength(0);
  await userEvent.click(radio("String one"));
  await expect.element(radio("String one")).toBeChecked();
  expect(getValue()).toBe("1");
});
it("retains a selected disabled item and permits another enabled choice", async () => {
  await show();
  await userEvent.click(radio("Zero"));
  await show({
    options: defaultOptions.map((option) => ({ ...option, disabled: option.value === 0 })),
  });
  await expect.element(radio("Zero")).toBeDisabled();
  expect(getValue()).toBe(0);
  await expect.element(radio("Zero")).toBeChecked();
  await userEvent.click(radio("Empty string"));
  await expect.element(radio("Empty string")).toBeChecked();
  expect(getValue()).toBe("");
});
it("keeps native registration and touched metadata across presentation switches", async () => {
  await show();
  await userEvent.click(radio("Zero"));
  await expect.element(radio("Zero")).toHaveFocus();
  // Leave the composite past its Clear action, to Submit, without submitting.
  await userEvent.tab();
  await userEvent.tab();
  await expect.element(submitButton).toHaveFocus();
  await expect.poll(() => getMeta()).toMatchObject({ isTouched: true });
  const before = getMeta();
  await show({ optionStyle: "segment" });
  await expect.element(radio("Zero")).toHaveTextContent("Zero");
  expect(getValue()).toBe(0);
  expect(registrationCount()).toBe(1);
  expect(getMeta()).toStrictEqual(before);
  await expect.element(radio("Zero")).toBeChecked();
});
it("Segment forwards the group ref/inputRef, radio roles and native ArrowRight keyboard selection", async () => {
  await show({ optionStyle: "segment" });
  await userEvent.click(radio("Zero"));
  await expect.element(radio("Zero")).toBeChecked();
  expect(controlRef.current).toBe(page.getByRole("radiogroup").element());
  expect(inputRef.current?.type).toBe("radio");
  await expect.element(radio("Zero")).toHaveFocus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(() => getValue()).toBe(false);
  await expect.element(radio("False label")).toHaveFocus();
});
it("canceling the native callback leaves model and checked state unchanged", async () => {
  await show();
  cancelChange = true;
  await userEvent.click(radio("Zero"));
  await expect.poll(() => slotChanged.mock.calls).toStrictEqual([[0]]);
  expect(changed).not.toHaveBeenCalled();
  expect(getValue()).toBeUndefined();
  await expect.element(radio("Zero")).not.toBeChecked();
  expect(checkedInputs()).toHaveLength(0);
});
it("honors disabled, hidden and readOnly without changing the field model or registration", async () => {
  await show();
  setValue(false);
  await expect.element(radio("False label")).toBeChecked();
  changed.mockClear();
  await show({ disabled: true, optionStyle: "segment" });
  await expect.element(radio("Zero")).toBeDisabled();
  await expect.element(clear).toBeDisabled();
  // A forced press reaches the disabled controls the way a pointer would, without Playwright's wait.
  await userEvent.click(radio("Zero"), { force: true });
  await userEvent.click(clear, { force: true });
  expect(getValue()).toBe(false);
  expect(changed).not.toHaveBeenCalled();
  await show({ readOnly: true });
  await expect.element(page.getByText("False label", { exact: true })).toBeVisible();
  expect(page.getByRole("radio").elements()).toHaveLength(0);
  expect(screen?.container.querySelector("b")?.textContent).toBe("False label");
  await show({ hidden: true });
  await expect.element(page.getByText("False label", { exact: true })).not.toBeInTheDocument();
  expect(page.getByRole("radio").elements()).toHaveLength(0);
  expect(registrationCount()).toBe(1);
  expect(getValue()).toBe(false);
});
it.each([0, false, ""])(
  "readOnly distinguishes unmatched %j from empty and keeps the raw value",
  async (value) => {
    await show();
    setValue(value);
    await show({ readOnly: true, options: [] });
    const unmatched = `${value === "" ? '""' : String(value)} · No matching option`;
    await expect.poll(() => document.body.textContent).toContain(unmatched);
    expect(getValue()).toBe(value);
    // Only null and undefined read as empty.
    setValue(null);
    await expect.poll(() => document.body.textContent).toContain("—Empty");
    expect(document.body.textContent).not.toContain("No matching option");
  },
);
it("custom readOnly receives original typed value and name", async () => {
  await show();
  setValue(false);
  await expect.element(radio("False label")).toBeChecked();
  await show({
    readOnly: true,
    renderReadOnly: ({ value, name }) => <strong>{`${name}:${typeof value}:${value}`}</strong>,
  });
  await expect.element(page.getByText("choice:boolean:false", { exact: true })).toBeVisible();
  expect(screen?.container.querySelector("strong")?.textContent).toBe("choice:boolean:false");
});
it("keeps business submit errors authoritative with no option membership validator", async () => {
  await show();
  await userEvent.click(radio("Blocked"));
  await submit();
  expect(submitted).not.toHaveBeenCalled();
  expect(getMeta()).toMatchObject({ errorMap: { onSubmit: "Business rejects blocked" } });
  await userEvent.click(radio("Zero"));
  await submit();
  expect(submitted).toHaveBeenCalledWith({ choice: 0, untouched: "kept" });
});
it("rejects duplicate typed options, +/-0, nonfinite numbers and invalid absence; 1 and string 1 coexist", () => {
  expect(defaultOptions).toHaveLength(6);
  expect(() =>
    checkRadioOptions<number | string>([
      { value: 1, label: "a" },
      { value: "1", label: "b" },
    ]),
  ).not.toThrow();
  expect(() =>
    checkRadioOptions([
      { value: 0, label: "a" },
      { value: -0, label: "b" },
    ]),
  ).toThrow("repeat");
  for (const value of [NaN, Infinity, -Infinity, null, undefined]) {
    expect(() => checkRadioOptions([{ value, label: "bad" }])).toThrow("finite primitive");
  }
  expect(() =>
    checkRadioOptions([
      { value: false, label: "a" },
      { value: false, label: "b" },
    ]),
  ).toThrow("repeat");
});
it("associates the native group label, description, required state and hidden input name", async () => {
  await show({ required: true });
  const group = page.getByRole("radiogroup");
  await expect.element(group).toHaveAccessibleName(/^Choice/);
  await expect.element(group).toHaveAccessibleDescription("Choose a method");
  await expect.element(group).toHaveAttribute("aria-required", "true");
  const inputs = [...document.querySelectorAll('input[type="radio"]')];
  expect(inputs).toHaveLength(defaultOptions.length);
  expect(inputs.every((input) => input.getAttribute("name") === "choice")).toBe(true);
});
it("semantic invalid submit reaches a native radio focus target and associates its error", async () => {
  await show();
  await userEvent.click(radio("Blocked"));
  await userEvent.click(submitButton);
  // Invalid focus goes to the field's label target, the first enabled option.
  await expect.element(radio("Zero")).toHaveFocus();
  await expect.element(radio("Zero")).toHaveAttribute("aria-invalid", "true");
  await expect.element(radio("Zero")).toHaveAccessibleDescription(/Business rejects blocked/);
  expect(getValue()).toBe("blocked");
});
it.each([{ readOnly: true }, { hidden: true }])(
  "rejects malformed options before presentation modes %j can hide them",
  async (mode) => {
    await expect(
      show({
        ...mode,
        options: [
          { value: 0, label: "First" },
          { value: -0, label: "Duplicate" },
        ],
      }),
    ).rejects.toThrow("repeat");
  },
);

it("merges Provider/Form leaves, inherits undefined and permits an explicit radio override", async () => {
  await show({
    providerConfig: { radioGroup: { optionStyle: "segment" } },
    formConfig: { radioGroup: { optionStyle: undefined } },
  });
  // A Segment option is a pressable surface holding its own label; a radio option sits beside one.
  await expect.element(radio("Zero")).toHaveTextContent("Zero");
  await userEvent.click(radio("Zero"));
  await show({
    providerConfig: { radioGroup: { optionStyle: "segment" } },
    formConfig: { radioGroup: { optionStyle: "radio" } },
  });
  await expect.element(radio("Zero")).toHaveTextContent("");
  await show({
    providerConfig: { radioGroup: { optionStyle: "segment" } },
    optionStyle: "radio",
  });
  await expect.element(radio("Zero")).toHaveTextContent("");
  expect(getValue()).toBe(0);
});
it("keeps all four variants while changing appearance without replacing native metadata", async () => {
  const variants = ["outlined", "filled", "borderless", "underlined"] as const;
  expect(variants).toHaveLength(4);
  await show();
  await userEvent.click(radio("Zero"));
  for (const variant of variants) {
    await show({ formConfig: { variant }, optionStyle: "segment" });
    // The field's variant is a data attribute the form styles read; no locator reaches the field.
    await expect
      .poll(() => document.querySelector(".tenon-form-field")?.getAttribute("data-form-variant"))
      .toBe(variant);
    expect(getValue()).toBe(0);
    expect(registrationCount()).toBe(1);
  }
});
it("blurs the whole composite only after leaving both radios and the clear action", async () => {
  await show();
  await userEvent.click(radio("Zero"));
  await expect.element(radio("Zero")).toHaveFocus();
  await userEvent.tab();
  await expect.element(clear).toHaveFocus();
  expect(blurred).not.toHaveBeenCalled();
  await userEvent.tab();
  await expect.element(submitButton).toHaveFocus();
  expect(blurred).toHaveBeenCalledTimes(1);
});
it("labels activate the actual native input and field label targets an enabled option", async () => {
  await show({
    options: defaultOptions.map((option) => ({ ...option, disabled: option.value === 0 })),
  });
  // The field label's target is the first enabled option, never the disabled Zero.
  // The label targets the option's native input, which no locator reaches.
  const fieldLabel = page.getByText("Choice", { exact: true }).element().closest("label");
  const target = document.getElementById(fieldLabel?.htmlFor ?? "");
  expect(target).toBeInstanceOf(HTMLInputElement);
  expect(target?.hasAttribute("disabled")).toBe(false);
  await userEvent.click(page.getByText("Empty string", { exact: true }));
  await expect.element(radio("Empty string")).toBeChecked();
  expect(getValue()).toBe("");
});

it.each(["radio", "segment"] as const)(
  "%s keeps labels unique and resolves every native radio to its original option name",
  async (optionStyle) => {
    await show({ optionStyle });
    await expect.element(radio("Zero")).toBeVisible();
    const ids = [...document.querySelectorAll("[id]")].map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(defaultOptions).toHaveLength(6);
    for (const option of defaultOptions) {
      const label = typeof option.label === "string" ? option.label : "False label";
      // The option's own label alone names the radio, not the group label as well.
      await expect.element(radio(label)).toHaveAccessibleName(label);
      // A Segment option holds its label; a radio option sits beside it.
      await expect.element(radio(label)).toHaveTextContent(optionStyle === "segment" ? label : "");
    }
    expect(screen?.container.querySelector("b")?.textContent).toBe("False label");
  },
);
