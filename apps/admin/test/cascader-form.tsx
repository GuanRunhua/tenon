import { useForm } from "@tanstack/react-form";
import type { FieldValidateFn } from "@tanstack/react-form";
import { StrictMode, useLayoutEffect, useState } from "react";
import { I18nextProvider } from "react-i18next";
import { vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";
import { z } from "zod";

import type {
  CascaderNode,
  CascaderPrimitive,
} from "#/components/tenon/tenon-form/components/tenon-form-cascader/utils/cascader-core.util.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

// One TenonFormCascader beside an unrelated field on a native form, shared by the split
// cascader browser tests.

export type { CascaderNode, CascaderPrimitive };
export type Model = {
  choice?: CascaderPrimitive | null;
  values?: CascaderPrimitive[] | null;
  secondValues?: CascaderPrimitive[] | null;
  nested: { notes: string };
};
export const defaults: Model = { nested: { notes: "kept" } };
const stableDefaultState = {
  errorMap: {},
  validationMetaMap: {
    onChange: undefined,
    onBlur: undefined,
    onSubmit: undefined,
    onMount: undefined,
    onServer: undefined,
    onDynamic: undefined,
  },
  formGroupStateBase: {},
};
export const tree: readonly CascaderNode[] = [
  {
    value: "Asia",
    label: <strong>Asia</strong>,
    textValue: "Asia",
    children: [
      {
        value: "CN",
        label: "China",
        children: [
          { value: 0, label: <em>Zero</em>, textValue: "Zero" },
          { value: false, label: "False" },
          { value: "", label: "Empty" },
          { value: "locked", label: "Locked leaf", disabled: true },
        ],
      },
      {
        value: "JP",
        label: "Japan",
        children: [
          { value: 1, label: "Tokyo" },
          { value: "1", label: "Osaka" },
        ],
      },
      {
        value: "empty-branch",
        label: "No enabled leaves",
        children: [{ value: "blocked-leaf", label: "Blocked", disabled: true }],
      },
    ],
  },
  {
    value: "disabled-region",
    label: "Disabled region",
    disabled: true,
    children: [{ value: "disabled-child", label: "Disabled child" }],
  },
];
export const i18n = createI18n();
export const changes =
  vi.fn<
    (value: CascaderPrimitive | CascaderPrimitive[] | null | undefined, notes: string) => void
  >();
export const blurs = vi.fn<() => void>();
export const submits = vi.fn<(value: Model, notes: string) => void>();
export const businessCalls =
  vi.fn<(value: CascaderPrimitive[] | null | undefined, notes: string) => void>();

// The event whose capture phase writes a pending replacement before the target handles it.
type CaptureEvent = "click" | "keydown" | "change";
// The mounted form's public API and the test's pending capture-phase writes.
export const harness: {
  read: () => Model;
  set: (value: CascaderPrimitive[] | null | undefined) => void;
  reset: () => void;
  unrelated: () => void;
  meta: () => void;
  clearTouched: () => void;
  submit: () => Promise<void>;
  errors: () => readonly unknown[];
  setBusiness: () => void;
  waiting: boolean;
  resolveWait: (() => void) | undefined;
  captureValue: { value: CascaderPrimitive[] | null | undefined; on?: "change" } | undefined;
  captureChoice: { value: CascaderPrimitive | null | undefined } | undefined;
} = {
  read: () => defaults,
  set: () => {},
  reset: () => {},
  unrelated: () => {},
  meta: () => {},
  clearTouched: () => {},
  submit: () => Promise.resolve(),
  errors: () => [],
  setBusiness: () => {},
  waiting: false,
  resolveWait: undefined,
  captureValue: undefined,
  captureChoice: undefined,
};

export function resetHarness() {
  changes.mockClear();
  blurs.mockClear();
  submits.mockClear();
  businessCalls.mockClear();
  harness.waiting = false;
  harness.resolveWait = undefined;
  harness.captureValue = undefined;
  harness.captureChoice = undefined;
}

export type Props = {
  mode?: "single" | "multiple";
  options?: readonly CascaderNode[];
  showSearch?: boolean;
  min?: number;
  max?: number;
  maxTagCount?: number;
  readOnly?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  allowClear?: boolean;
  initial?: Model;
  name?: "values" | "secondValues";
  wait?: boolean;
  business?: boolean;
  schema?: boolean;
  asyncAlways?: boolean;
  generation?: number;
};
function Harness({
  mode = "multiple",
  options = tree,
  showSearch = true,
  min,
  max,
  maxTagCount = 3,
  readOnly = false,
  // Absent unless a test sets it, as on a page, so the field inherits the Form's state.
  disabled,
  hidden = false,
  allowClear = false,
  initial = defaults,
  name = "values",
  wait = false,
  business = false,
  schema = false,
  asyncAlways = false,
  generation = 0,
}: Props) {
  const [stableInitial] = useState(initial);
  const form = useForm({
    defaultValues: stableInitial,
    defaultState: stableDefaultState,
    validators: {
      onSubmitAsync: async () => {
        if (wait) {
          harness.waiting = true;
          await new Promise<void>((resolve) => {
            harness.resolveWait = resolve;
          });
        }
        return undefined;
      },
    },
    onSubmit: ({ value }) => {
      const notes: string = value.nested.notes;
      submits(value, notes);
    },
  });
  const { TenonFormItem, TenonFormCascader: Control } = useTenonFormFields(form);
  const guardName = mode === "single" ? "choice" : name;
  useLayoutEffect(() => {
    harness.read = () => form.state.values;
    harness.set = (value) => form.setFieldValue(name, value);
    harness.reset = () => form.reset();
    harness.unrelated = () =>
      form.setFieldValue("nested.notes", form.state.values.nested.notes + "!");
    harness.meta = () =>
      form.setFieldMeta(guardName, (previous) => ({ ...previous, isTouched: true }));
    harness.clearTouched = () =>
      form.setFieldMeta(guardName, (previous) => ({ ...previous, isTouched: false }));
    harness.submit = () => form.handleSubmit();
    harness.errors = () => form.getFieldMeta(guardName)?.errors ?? [];
    harness.setBusiness = () =>
      form.setFieldMeta(guardName, (previous) => ({
        ...previous,
        isTouched: true,
        errorMap: { ...previous.errorMap, onSubmit: "Later business" },
      }));
  });
  const common = {
    options,
    showSearch,
    readOnly,
    disabled,
    hidden,
    allowClear,
    label: "Categories",
    description: "Choose complete leaf paths",
    required: true,
  };
  const validate: FieldValidateFn<Model, typeof name, Model[typeof name]> = ({
    value,
    fieldApi,
  }) => {
    const notes: string = fieldApi.form.state.values.nested.notes;
    businessCalls(value, notes);
    return business ? "Business function" : undefined;
  };
  const schemaValidator = z
    .array(z.union([z.string(), z.number(), z.boolean()]))
    .nullable()
    .optional()
    .refine(() => !business, "Business schema");
  function renderField() {
    if (mode === "single") {
      return (
        <Control
          key={generation}
          {...common}
          name="choice"
          listeners={{
            onChange: ({ value, fieldApi }) => {
              const notes: string = fieldApi.form.state.values.nested.notes;
              changes(value, notes);
            },
            onBlur: () => blurs(),
          }}
        />
      );
    }
    if (schema) {
      return (
        <Control
          key={generation}
          {...common}
          name={name}
          multiple
          minSelected={min}
          maxSelected={max}
          maxTagCount={maxTagCount}
          asyncAlways={asyncAlways}
          validators={{ onSubmit: schemaValidator }}
          listeners={{
            onChange: ({ value, fieldApi }) => {
              const notes: string = fieldApi.form.state.values.nested.notes;
              changes(value, notes);
            },
            onBlur: () => blurs(),
          }}
        />
      );
    }
    return (
      <Control
        key={generation}
        {...common}
        name={name}
        multiple
        minSelected={min}
        maxSelected={max}
        maxTagCount={maxTagCount}
        asyncAlways={asyncAlways}
        validators={{ onSubmit: validate }}
        listeners={{
          onChange: ({ value, fieldApi }) => {
            const notes: string = fieldApi.form.state.values.nested.notes;
            changes(value, notes);
          },
          onBlur: () => blurs(),
        }}
      />
    );
  }
  const field = renderField();
  // A pending replacement applies at the first click or keydown capture; a Base UI Checkbox
  // toggles in the change event of its hidden input, dispatched from inside the click, so a
  // replacement marked "change" applies there, sharing the target's own event before React renders.
  function applyCapturedValue(on: CaptureEvent) {
    if (harness.captureChoice !== undefined && on !== "change") {
      const current = harness.captureChoice.value;
      harness.captureChoice = undefined;
      form.setFieldValue("choice", current);
    }
    const pending = harness.captureValue;
    if (pending !== undefined && (pending.on === "change") === (on === "change")) {
      harness.captureValue = undefined;
      form.setFieldValue(name, pending.value);
    }
  }
  return (
    <I18nextProvider i18n={i18n}>
      <TenonForm
        form={form}
        layout="vertical"
        aria-label="Native cascader production"
        onClickCapture={() => applyCapturedValue("click")}
        onKeyDownCapture={() => applyCapturedValue("keydown")}
        onChangeCapture={() => applyCapturedValue("change")}
      >
        {/* Above the field, so the open popup never covers it. */}
        <button type="button">Outside</button>
        {field}
        <TenonFormItem name="nested.notes" label="Notes">
          {({ field, controlProps }) => (
            <input
              {...controlProps}
              value={field.state.value}
              onChange={(event) => field.handleChange(event.currentTarget.value)}
              onBlur={field.handleBlur}
            />
          )}
        </TenonFormItem>
        <button type="reset">Reset</button>
        <button type="submit">Submit</button>
      </TenonForm>
    </I18nextProvider>
  );
}

let screen: RenderResult | undefined;
let isStrict = false;
function harnessElement(props: Props) {
  return isStrict ? (
    <StrictMode>
      <Harness {...props} />
    </StrictMode>
  ) : (
    <Harness {...props} />
  );
}
export async function mount(props: Props = {}, strict = false) {
  isStrict = strict;
  screen = await render(harnessElement(props));
}
// Renders the same form again with new props, as a page does.
export async function update(props: Props = {}) {
  await screen?.rerender(harnessElement(props));
}

export const main = page.getByRole("combobox", { name: "Categories" });
export const search = page.getByRole("textbox", { name: "Search options", exact: true });
export const selectionPopup = page.getByRole("dialog", { name: "Categories", exact: true });
// Named by the field and its more button, or, read-only, by its own label.
export const overflowPopup = page.getByRole("dialog", { name: /more selected( options)?$/i });
export const results = page.getByRole("list", { name: "Matching leaf paths" }).getByRole("button");
export const columns = page.getByRole("group", { name: /^Level \d+$/ });
export function node(text: string) {
  return page.getByRole("button", { name: text, exact: true });
}
export function batch(text: string) {
  return page.getByRole("checkbox", { name: text, exact: true });
}
export function button(text: string) {
  return page.getByRole("button", { name: text, exact: true });
}
export function more(count: number) {
  return page.getByRole("button", { name: new RegExp(`${count} more selected$`) });
}
export const clear = page.getByRole("button", { name: "Clear options", exact: true });
export const fieldLabel = page.getByText("Categories", { exact: true });
export function errorText() {
  return harness.errors().join(" ");
}
