// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { domMax, LazyMotion } from "motion/react";
import { act, createRef, useEffect } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import type { TenonFormConfig } from "../../hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";
import type { TenonFormRadioGroupOption as RadioOption } from "../../types/tenon-form-fields.types.ts";
import { TenonFormConfigProvider } from "../tenon-form-config-provider/tenon-form-config-provider.tsx";
import { checkRadioOptions } from "./tenon-form-radio-group.tsx";

type Value = string | number | boolean | null | undefined;
type Model = { choice: Value; untouched: string };
const defaults: Model = { choice: undefined, untouched: "kept" };
const defaultOptions: readonly RadioOption<NonNullable<Value>>[] = [
  { value: 0, label: "Zero" },
  { value: false, label: <b>False label</b> },
  { value: "", label: "Empty string" },
  { value: 1, label: "Number one" },
  { value: "1", label: "String one" },
  { value: "blocked", label: "Blocked" },
];
let root: ReturnType<typeof createRoot> | undefined;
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
let media: EventTarget & { matches: boolean };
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
  options?: readonly RadioOption<NonNullable<Value>>[];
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
async function render(props: Parameters<typeof Harness>[0] = {}) {
  if (!root) {
    const element = document.createElement("div");
    document.body.append(element);
    root = createRoot(element);
  }
  await act(async () => root?.render(<Harness {...props} />));
}
function radio(name: string) {
  const element = [...document.querySelectorAll('[role="radio"]')].find((node) => {
    return node.textContent === name || node.parentElement?.textContent === name;
  });
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Missing radio ${name}`);
  }
  return element;
}
function button(text: string) {
  const element = [...document.querySelectorAll("button")].find(
    (node) => node.textContent === text,
  );
  if (!element) {
    throw new Error(`Missing button ${text}`);
  }
  return element;
}
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => media);
  changed.mockClear();
  blurred.mockClear();
  submitted.mockClear();
  slotChanged.mockClear();
  cancelChange = false;
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
it("preserves declared undefined on mount without selection, change callback or controlled warning", async () => {
  const error = vi.spyOn(console, "error");
  await render();
  expect(getValue()).toBeUndefined();
  expect(changed).not.toHaveBeenCalled();
  expect(document.querySelectorAll('input[type="radio"]:checked')).toHaveLength(0);
  expect(registrationCount()).toBe(1);
  expect(error.mock.calls.flat().join(" ")).not.toMatch(/uncontrolled|controlled/);
});
it.each([0, false, "", 1, "1"])(
  "round trips original primitive %j through native Radio",
  async (value) => {
    await render();
    const option = defaultOptions.find((item) => item.value === value);
    if (!option) {
      throw new Error("Missing fixture option");
    }
    const label = typeof option.label === "string" ? option.label : "False label";
    await act(async () => radio(label).click());
    expect(getValue()).toBe(value);
    expect(changed).toHaveBeenLastCalledWith(value);
    expect(slotChanged).toHaveBeenLastCalledWith(value);
    expect(document.querySelectorAll('input[type="radio"]:checked')).toHaveLength(1);
  },
);
it("maps null and undefined to controlled absence and resets to actual undefined", async () => {
  await render();
  await act(async () => {
    setValue(null);
  });
  expect(getValue()).toBeNull();
  expect(document.querySelectorAll("input:checked")).toHaveLength(0);
  await act(async () => radio("Zero").click());
  await act(async () => reset());
  expect(getValue()).toBeUndefined();
  expect(document.querySelectorAll("input:checked")).toHaveLength(0);
});
it("clears with a separate non-submit action, retains focus and never toggles selected radio off", async () => {
  await render();
  await act(async () => radio("Zero").click());
  const before = changed.mock.calls.length;
  await act(async () => radio("Zero").click());
  expect(getValue()).toBe(0);
  expect(changed).toHaveBeenCalledTimes(before);
  await act(async () => button("Clear").click());
  expect(getValue()).toBeNull();
  expect(document.activeElement).toBe(button("Clear"));
  expect(submitted).not.toHaveBeenCalled();
  expect(document.querySelectorAll("input:checked")).toHaveLength(0);
});
it("keeps the raw unmatched model and submits under real Tenon noValidate despite native missing membership", async () => {
  await render({ required: true });
  await act(async () => setValue("legacy"));
  expect(getValue()).toBe("legacy");
  expect(document.querySelector("[data-unmatched]")?.textContent).toContain("legacy");
  const form = document.querySelector("form");
  if (!form) {
    throw new Error("Missing form");
  }
  expect(form.noValidate).toBe(true);
  // Retained counterexample: HTML required radios demand membership; Tenon delegates validation.
  expect(form.checkValidity()).toBe(false);
  await act(async () => {
    form.requestSubmit();
  });
  await vi.waitFor(() =>
    expect(submitted).toHaveBeenCalledWith({ choice: "legacy", untouched: "kept" }),
  );
});
it("preserves selected value when options are removed and allows repair", async () => {
  await render();
  await act(async () => radio("Number one").click());
  changed.mockClear();
  await render({ options: defaultOptions.filter((option) => option.value !== 1) });
  expect(getValue()).toBe(1);
  expect(changed).not.toHaveBeenCalled();
  expect(document.querySelectorAll("input:checked")).toHaveLength(0);
  await act(async () => radio("String one").click());
  expect(getValue()).toBe("1");
});
it("retains a selected disabled item and permits another enabled choice", async () => {
  await render();
  await act(async () => radio("Zero").click());
  await render({
    options: defaultOptions.map((option) => ({ ...option, disabled: option.value === 0 })),
  });
  expect(getValue()).toBe(0);
  expect(radio("Zero").getAttribute("aria-checked")).toBe("true");
  await act(async () => radio("Empty string").click());
  expect(getValue()).toBe("");
});
it("keeps native registration and touched metadata across presentation switches", async () => {
  await render();
  await act(async () => {
    radio("Zero").click();
    radio("Zero").focus();
  });
  await act(async () => button("Submit").focus());
  expect(getMeta()).toMatchObject({ isTouched: true });
  const before = getMeta();
  await render({ optionStyle: "segment" });
  expect(getValue()).toBe(0);
  expect(registrationCount()).toBe(1);
  expect(getMeta()).toStrictEqual(before);
  expect(radio("Zero").getAttribute("aria-checked")).toBe("true");
});
it("Segment forwards the group ref/inputRef, radio roles and native ArrowRight keyboard selection", async () => {
  await render({ optionStyle: "segment" });
  await act(async () => radio("Zero").click());
  expect(controlRef.current?.getAttribute("role")).toBe("radiogroup");
  expect(inputRef.current?.type).toBe("radio");
  await act(async () => {
    radio("Zero").focus();
    radio("Zero").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  });
  await vi.waitFor(() => expect(getValue()).toBe(false));
  expect(document.activeElement).toBe(radio("False label"));
});
it("canceling the native callback leaves model and checked state unchanged", async () => {
  await render();
  cancelChange = true;
  await act(async () => radio("Zero").click());
  expect(slotChanged).toHaveBeenCalledWith(0);
  expect(changed).not.toHaveBeenCalled();
  expect(getValue()).toBeUndefined();
  expect(document.querySelectorAll("input:checked")).toHaveLength(0);
});
it("honors disabled, hidden and readOnly without changing the field model or registration", async () => {
  await render();
  await act(async () => setValue(false));
  changed.mockClear();
  await render({ disabled: true, optionStyle: "segment" });
  await act(async () => {
    radio("Zero").click();
    button("Clear").click();
  });
  expect(getValue()).toBe(false);
  expect(changed).not.toHaveBeenCalled();
  await render({ readOnly: true });
  expect(document.querySelectorAll('[role="radio"]')).toHaveLength(0);
  expect(document.querySelector("b")?.textContent).toBe("False label");
  await render({ hidden: true });
  expect(document.querySelectorAll('[role="radio"]')).toHaveLength(0);
  expect(registrationCount()).toBe(1);
  expect(getValue()).toBe(false);
});
it.each([0, false, ""])(
  "readOnly distinguishes unmatched %j from empty and keeps the raw value",
  async (value) => {
    await render();
    await act(async () => setValue(value));
    await render({ readOnly: true, options: [] });
    expect(document.body.textContent).toContain(
      `${value === "" ? '""' : String(value)} · No matching option`,
    );
    expect(getValue()).toBe(value);
    // Only null and undefined read as empty.
    await act(async () => setValue(null));
    expect(document.body.textContent).toContain("—Empty");
    expect(document.body.textContent).not.toContain("No matching option");
  },
);
it("custom readOnly receives original typed value and name", async () => {
  await render();
  await act(async () => setValue(false));
  await render({
    readOnly: true,
    renderReadOnly: ({ value, name }) => <strong>{`${name}:${typeof value}:${value}`}</strong>,
  });
  expect(document.querySelector("strong")?.textContent).toBe("choice:boolean:false");
});
it("keeps business submit errors authoritative with no option membership validator", async () => {
  await render();
  await act(async () => radio("Blocked").click());
  await act(async () => submit());
  expect(submitted).not.toHaveBeenCalled();
  expect(getMeta()).toMatchObject({ errorMap: { onSubmit: "Business rejects blocked" } });
  await act(async () => radio("Zero").click());
  await act(async () => submit());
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
  await render({ required: true });
  const group = controlRef.current;
  if (!group) {
    throw new Error("Missing group ref");
  }
  const labelId = group.getAttribute("aria-labelledby");
  const descriptionId = group.getAttribute("aria-describedby");
  expect(document.getElementById(labelId ?? "")?.textContent).toContain("Choice");
  expect(document.getElementById(descriptionId ?? "")?.textContent).toBe("Choose a method");
  expect(group.getAttribute("aria-required")).toBe("true");
  expect(
    [...document.querySelectorAll('input[type="radio"]')].every(
      (input) => input.getAttribute("name") === "choice",
    ),
  ).toBe(true);
});
it("semantic invalid submit reaches a native radio focus target and associates its error", async () => {
  await render();
  await act(async () => radio("Blocked").click());
  const form = document.querySelector("form");
  if (!form) {
    throw new Error("Missing form");
  }
  await act(async () => form.requestSubmit());
  await vi.waitFor(() => expect(document.activeElement?.getAttribute("role")).toBe("radio"));
  expect(document.activeElement?.getAttribute("aria-invalid")).toBe("true");
  const description = document.activeElement?.getAttribute("aria-describedby");
  const messages = description
    ?.split(" ")
    .map((id) => document.getElementById(id)?.textContent)
    .join(" ");
  expect(messages).toContain("Business rejects blocked");
  expect(getValue()).toBe("blocked");
});
it.each([{ readOnly: true }, { hidden: true }])(
  "rejects malformed options before presentation modes %j can hide them",
  async (mode) => {
    await expect(
      render({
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
  await render({
    providerConfig: { radioGroup: { optionStyle: "segment" } },
    formConfig: { radioGroup: { optionStyle: undefined } },
  });
  // A Segment option is a pressable surface holding its own label; a radio option sits beside one.
  expect(radio("Zero").textContent).toBe("Zero");
  await act(async () => radio("Zero").click());
  await render({
    providerConfig: { radioGroup: { optionStyle: "segment" } },
    formConfig: { radioGroup: { optionStyle: "radio" } },
  });
  expect(radio("Zero").textContent).toBe("");
  await render({
    providerConfig: { radioGroup: { optionStyle: "segment" } },
    optionStyle: "radio",
  });
  expect(radio("Zero").textContent).toBe("");
  expect(getValue()).toBe(0);
});
it("keeps all four variants while changing appearance without replacing native metadata", async () => {
  const variants = ["outlined", "filled", "borderless", "underlined"] as const;
  expect(variants).toHaveLength(4);
  await render();
  await act(async () => radio("Zero").click());
  for (const variant of variants) {
    await render({ formConfig: { variant }, optionStyle: "segment" });
    expect(document.querySelector(".tenon-form-field")?.getAttribute("data-form-variant")).toBe(
      variant,
    );
    expect(getValue()).toBe(0);
    expect(registrationCount()).toBe(1);
  }
});
it("blurs the whole composite only after leaving both radios and the clear action", async () => {
  await render();
  await act(async () => radio("Zero").focus());
  await act(async () => button("Clear").focus());
  expect(blurred).not.toHaveBeenCalled();
  await act(async () => button("Submit").focus());
  expect(blurred).toHaveBeenCalledTimes(1);
});
it("labels activate the actual native input and field label targets an enabled option", async () => {
  await render({
    options: defaultOptions.map((option) => ({ ...option, disabled: option.value === 0 })),
  });
  const fieldLabel = document.querySelector(".tenon-form-label");
  if (!(fieldLabel instanceof HTMLLabelElement)) {
    throw new Error("Missing field label");
  }
  const target = document.getElementById(fieldLabel.htmlFor);
  expect(target?.getAttribute("disabled")).toBeNull();
  const label = [...document.querySelectorAll("label")].find(
    (node) => node.textContent === "Empty string",
  );
  if (!label) {
    throw new Error("Missing option label");
  }
  await act(async () => label.click());
  expect(getValue()).toBe("");
});

it.each(["radio", "segment"] as const)(
  "%s keeps labels unique and resolves every native radio to its original option name",
  async (optionStyle) => {
    await render({ optionStyle });
    const ids = [...document.querySelectorAll("[id]")].map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(defaultOptions).toHaveLength(6);
    for (const option of defaultOptions) {
      const label = typeof option.label === "string" ? option.label : "False label";
      const item = radio(label);
      const labelIds = item.getAttribute("aria-labelledby")?.split(" ") ?? [];
      expect(labelIds).toHaveLength(1);
      const optionLabel = document.getElementById(labelIds[0] ?? "");
      expect(optionLabel?.textContent).toBe(label);
      expect(optionLabel?.id).not.toBe(controlRef.current?.getAttribute("aria-labelledby"));
      expect(item.contains(optionLabel)).toBe(optionStyle === "segment");
    }
    expect(document.querySelector("b")?.textContent).toBe("False label");
  },
);
