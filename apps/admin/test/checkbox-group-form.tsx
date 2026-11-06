import { useForm } from "@tanstack/react-form";
import { LazyMotion, domMax } from "motion/react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { z } from "zod";

import { TenonFormConfigProvider } from "#/components/tenon/tenon-form/components/tenon-form-config-provider/tenon-form-config-provider.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

// One TenonFormCheckboxGroup on a native form, shared by the split checkbox group browser tests.

export type Value = readonly (string | number | boolean)[] | null | undefined;
type Option = { value: string | number | boolean; label: ReactNode; disabled?: boolean };
export type Config = {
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
export const i18n = createI18n();
export const changed = vi.fn<(value: Value) => void>();
export const blurred = vi.fn<() => void>();
export const submitted = vi.fn<(props: unknown) => void>();

// The mounted form's public API, captured by the harness.
export const harness: {
  setConfig: (patch: Partial<Config>) => number;
  committed: number;
  getValue: () => Value;
  setValue: (value: Value) => void;
  getErrors: () => unknown;
  replaceError: (error: unknown) => void;
  isTouched: () => boolean;
  direct: () => Promise<void>;
  reset: () => void;
  release: (() => void) | undefined;
} = {
  setConfig: () => 0,
  committed: 0,
  getValue: () => undefined,
  setValue: () => {},
  getErrors: () => undefined,
  replaceError: () => {},
  isTouched: () => false,
  direct: () => Promise.resolve(),
  reset: () => {},
  release: undefined,
};

export function resetHarness() {
  changed.mockClear();
  blurred.mockClear();
  submitted.mockClear();
  harness.release = undefined;
  harness.committed = 0;
}

function Harness() {
  const [state, update] = useState({ config: initial, version: 0 });
  const form = useForm({
    defaultValues: defaults,
    onSubmit: submitted,
    validators: {
      onSubmitAsync: async () => {
        if (state.config.business === "async") {
          await new Promise<void>((resolve) => {
            harness.release = resolve;
          });
        }
      },
    },
  });
  useEffect(() => {
    let version = 0;
    harness.setConfig = (patch) => {
      version += 1;
      const next = version;
      update((old) => ({ config: { ...old.config, ...patch }, version: next }));
      return next;
    };
    harness.getValue = () => form.state.values.values;
    harness.setValue = (value) => form.setFieldValue("values", value);
    harness.getErrors = () => form.getFieldMeta("values")?.errorMap;
    harness.replaceError = (error) =>
      form.setFieldMeta("values", (meta) => ({
        ...meta,
        errorMap: { ...meta.errorMap, onSubmit: error },
      }));
    harness.isTouched = () => form.getFieldMeta("values")?.isTouched ?? false;
    harness.direct = () => form.handleSubmit();
    harness.reset = () => form.reset();
  }, [form]);
  // A parent's effect runs after its children's, so this marks a configuration whose field
  // effects have all run.
  useEffect(() => {
    harness.committed = state.version;
  }, [state.version]);
  const { TenonFormCheckboxGroup } = useTenonFormFields(form);
  const config = state.config;
  return (
    <I18nextProvider i18n={i18n}>
      <LazyMotion features={domMax} strict>
        <TenonFormConfigProvider checkboxGroup={{ orientation: config.providerOrientation }}>
          <TenonForm form={form} checkboxGroup={{ orientation: config.formOrientation }}>
            {config.business === "schema" ? (
              <TenonFormCheckboxGroup
                name="values"
                label="Methods"
                description="Choose delivery methods"
                options={config.options}
                minSelected={config.min}
                maxSelected={config.max}
                showSelectAll={config.showSelectAll}
                allowClear={config.allowClear}
                hidden={config.hidden}
                readOnly={config.readOnly}
                disabled={config.disabled}
                orientation={config.orientation}
                renderReadOnly={
                  config.customReadonly ? ({ value }) => <p>{JSON.stringify(value)}</p> : undefined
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
                options={config.options}
                minSelected={config.min}
                maxSelected={config.max}
                showSelectAll={config.showSelectAll}
                allowClear={config.allowClear}
                hidden={config.hidden}
                readOnly={config.readOnly}
                disabled={config.disabled}
                orientation={config.orientation}
                renderReadOnly={
                  config.customReadonly ? ({ value }) => <p>{JSON.stringify(value)}</p> : undefined
                }
                validators={{
                  onSubmitAsync:
                    config.business === "fieldAsync"
                      ? async () => {
                          await new Promise((resolve) => setTimeout(resolve, 2));
                          return "async-business";
                        }
                      : undefined,
                  onSubmit: () => (config.business === "sync" ? "sync-business" : undefined),
                }}
                listeners={{
                  onChange: ({ value }) => changed(value),
                  onBlur: blurred,
                }}
              />
            )}
            <button type="submit">Submit</button>
            <button type="button">Outside</button>
          </TenonForm>
        </TenonFormConfigProvider>
      </LazyMotion>
    </I18nextProvider>
  );
}

// Changes the configuration and waits until its field effects have run.
export async function change(patch: Partial<Config>) {
  const version = harness.setConfig(patch);
  await expect.poll(() => harness.committed).toBe(version);
}
export async function mount(patch: Partial<Config> = {}) {
  await render(<Harness />);
  await change(patch);
}
// Seeds the model through the form's public API, outside the user's writes.
export function seed(value: Value) {
  harness.setValue(value);
  changed.mockClear();
}
export function errorText() {
  return JSON.stringify(harness.getErrors());
}

export function checkbox(label: string) {
  return page.getByRole("checkbox", { name: label, exact: true });
}
export const clear = page.getByRole("button", { name: "Clear selection", exact: true });
export const composite = page.getByRole("group", { name: "Methods", exact: true });
export const outside = page.getByRole("button", { name: "Outside", exact: true });
// The browser's own submission, from the submit button.
export async function domSubmit() {
  await userEvent.click(page.getByRole("button", { name: "Submit", exact: true }));
}
