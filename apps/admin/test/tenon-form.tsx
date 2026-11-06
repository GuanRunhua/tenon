import { revalidateLogic, useForm } from "@tanstack/react-form";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";
import { z } from "zod";

import { PreferenceConfigProvider } from "#/components/appearance/preference-config-provider/preference-config-provider.tsx";
import { useFormPresentation } from "#/components/form/form-presentation/hooks/use-form-presentation.ts";
import type { TenonFormItemPresentationProps } from "#/components/tenon/tenon-form/components/tenon-form-field/tenon-form-field.tsx";
import { useTenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import type { TenonFormConfig } from "#/components/tenon/tenon-form/hooks/use-tenon-form-config.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { Input } from "#/components/ui/input.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonRemoteException, VALIDATION_RULES } from "@tenon/exceptions";

// The shared harness of the split TenonForm tests: the real public bound Item and existing Input on
// a native form, a native form-level schema, every member failing its own submit check, and the
// native handles a business keeps. No production test owner is injected.

export type Model = {
  email: string;
  record: string;
  hiddenValue: string;
  unrendered: string;
  uiNote: string;
  joinedAt: Date;
};
export const DEFAULTS: Model = {
  email: "sam@example.test",
  record: "DEMO",
  hiddenValue: "source",
  unrendered: "valid",
  uiNote: "local",
  joinedAt: new Date("2026-10-01T00:00:00Z"),
};
export const i18n = createI18n();
export const calls: Model[] = [];
export const fieldMounts = new Map<string, object[]>();

// Native form handles, set by the mounted harness.
type Handles = {
  submit: () => Promise<void>;
  setEmail: (value: string) => void;
  setHidden: (value: string) => void;
  setUnrendered: (value: string) => void;
  setServer: () => void;
  setFormServer: () => void;
  setSummaryName: (value: string) => void;
  setSummarySource: (value: string) => void;
  setSummaryContact: (value: string) => void;
  readSummaryErrorMap: () => unknown;
  registrationCount: () => number;
  isValidating: () => boolean;
};
export const harness: Partial<Handles> = {};
let screen: RenderResult | undefined;
export function handle<Name extends keyof Handles>(name: Name): Handles[Name] {
  const value = harness[name];
  if (!value) {
    throw new Error(`Harness handle ${name} missing`);
  }
  return value;
}

export function resetHarness() {
  calls.length = 0;
  fieldMounts.clear();
  screen = undefined;
  for (const key of Object.keys(harness)) {
    Reflect.deleteProperty(harness, key);
  }
}

export function Harness({
  readOnly,
  helperType = "warning",
  helperContent = "Check your inbox",
  instructions = "Persistent instructions",
  hidden = false,
  fieldReadOnly,
  profile = {},
  emailLabel = "Email",
}: {
  readOnly?: boolean;
  helperType?: "info" | "warning" | "error";
  helperContent?: ReactNode;
  instructions?: TenonFormItemPresentationProps["description"];
  hidden?: boolean;
  fieldReadOnly?: boolean;
  profile?: TenonFormConfig;
  emailLabel?: string;
}) {
  const form = useForm({
    defaultValues: DEFAULTS,
    validationLogic: revalidateLogic(),
    validators: {
      onSubmitAsync: async (): Promise<TenonRemoteException | undefined> => undefined,
      onDynamic: ({ value }) => {
        const fields: { hiddenValue?: string; unrendered?: string } = {};
        if (!value.hiddenValue) {
          fields.hiddenValue = "Hidden value required";
        }
        if (!value.unrendered) {
          fields.unrendered = "Unrendered value required";
        }
        return Object.keys(fields).length > 0
          ? { form: "Review missing values", fields }
          : undefined;
      },
    },
    onSubmit: ({ value }) => {
      calls.push(value);
    },
  });
  useEffect(() => {
    harness.submit = () => form.handleSubmit();
    harness.setEmail = (value) => form.setFieldValue("email", value);
    harness.setHidden = (value) => form.setFieldValue("hiddenValue", value);
    harness.setUnrendered = (value) => form.setFieldValue("unrendered", value);
    harness.setServer = () =>
      form.setFieldMeta("email", (before) => ({
        ...before,
        isTouched: true,
        errorMap: { ...before.errorMap, onServer: { message: "secret remote diagnostic" } },
      }));
    harness.setFormServer = () =>
      form.setErrorMap({
        onSubmit: new TenonRemoteException({
          ...TENON_ERRORS.BAD_REQUEST,
          requestId: "form-reference",
          data: {
            issues: [{ path: ["removed", "contact"], code: VALIDATION_RULES.INVALID_VALUE.code }],
          },
        }),
      });
    harness.registrationCount = () =>
      Object.values(form.fieldInfo).filter((field) => field?.instance).length;
    harness.isValidating = () => form.state.isValidating;
  }, [form]);
  const { TenonFormItem } = useTenonFormFields(form);
  return (
    <TenonForm<Model> form={form} {...profile} readOnly={readOnly}>
      <TenonFormItem
        name="email"
        label={emailLabel}
        required
        hidden={hidden}
        readOnly={fieldReadOnly}
        helperText={{ content: helperContent, type: helperType }}
        description={instructions}
        validators={{
          onChange: ({ value }) => (value ? undefined : "Required email"),
          onBlur: ({ value }) => (value ? undefined : "Required email"),
          onChangeAsync: z.string().refine(async (value) => value !== "taken@example.test"),
        }}
        listeners={{
          onMount: ({ fieldApi }) => {
            const previous = fieldMounts.get("email") ?? [];
            previous.push(fieldApi);
            fieldMounts.set("email", previous);
          },
        }}
      >
        {({ field, controlProps }) => (
          <Input
            {...controlProps}
            value={field.state.value}
            onChange={(event) => field.handleChange(event.target.value)}
            onBlur={field.handleBlur}
          />
        )}
      </TenonFormItem>
      <TenonFormItem
        name="record"
        label="Record"
        readOnly
        renderReadOnly={({ value, name }) => (
          <strong>
            {name}: {value}
          </strong>
        )}
      >
        {({ field, controlProps }) => (
          <Input
            {...controlProps}
            value={field.state.value}
            onChange={(event) => field.handleChange(event.target.value)}
            onBlur={field.handleBlur}
          />
        )}
      </TenonFormItem>
      <TenonFormItem name="hiddenValue" label="Hidden source" hidden>
        {() => null}
      </TenonFormItem>
      <button type="submit">Submit</button>
      <button type="reset">Reset</button>
    </TenonForm>
  );
}

const SUMMARY_SCHEMA = z
  .object({
    name: z.string().min(1),
    requestSource: z.string().min(1),
    contact: z.object({ email: z.string().min(1) }),
  })
  .superRefine((value, context) => {
    if (value.name === "root-error") {
      context.addIssue({ code: "custom", message: "Root schema diagnostic", path: [] });
    }
  });

// Match the Demo's native form-level Standard Schema flow, including its duplicated form/field maps.
export function SummarySchemaHarness({ isNameRendered = true }: { isNameRendered?: boolean }) {
  const form = useForm({
    defaultValues: { name: "Sam", requestSource: "demo", contact: { email: "valid" } },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: SUMMARY_SCHEMA },
  });
  const { TenonFormItem } = useTenonFormFields(form);
  useEffect(() => {
    harness.submit = () => form.handleSubmit();
    harness.setSummaryName = (value) => form.setFieldValue("name", value);
    harness.setSummarySource = (value) => form.setFieldValue("requestSource", value);
    harness.setSummaryContact = (value) => form.setFieldValue("contact.email", value);
    harness.readSummaryErrorMap = () => form.state.errorMap;
  }, [form]);
  return (
    <TenonForm form={form}>
      {isNameRendered && (
        <TenonFormItem name="name" label="Display name" required>
          {({ field, controlProps }) => (
            <Input
              {...controlProps}
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
            />
          )}
        </TenonFormItem>
      )}
      <TenonFormItem name="requestSource" label="Request source" hidden required>
        {() => null}
      </TenonFormItem>
      <button type="submit">Submit</button>
    </TenonForm>
  );
}

// Read ambient configuration through its production consumer hook.
export function ConfigConsumer() {
  return <output aria-label="Tenon config">{JSON.stringify(useTenonFormConfig())}</output>;
}
// Read the legacy profile through its own production hook.
export function LegacyConfigConsumer() {
  return <output aria-label="Legacy config">{JSON.stringify(useFormPresentation())}</output>;
}
export function readConfig(name: "Tenon config" | "Legacy config"): unknown {
  return JSON.parse(page.getByRole("status", { name }).element().textContent ?? "null");
}

function Providers({ children }: { children: ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <PreferenceConfigProvider>{children}</PreferenceConfigProvider>
    </I18nextProvider>
  );
}

// Mount with the real translation owner instead of mocking feedback strings; a later call reuses
// the mounted native instance for parent and configuration transitions.
export async function mountForm(element: ReactNode = <Harness />) {
  if (screen) {
    await screen.rerender(element);
  } else {
    screen = await render(element, { wrapper: Providers });
  }
  return screen;
}

export const emailInput = page.getByRole("textbox", { name: /^Email/ });

// Types the whole value as a user does, then leaves the field so blur validation runs too.
export async function edit(value: string) {
  await userEvent.fill(emailInput, value);
  await userEvent.tab();
  // Native async validators run on timers after the change.
  await expect.poll(() => handle("isValidating")()).toBe(false);
}

// The summary is a live region without a role, so it is found by its slot.
export function summary() {
  const element = document.querySelector('[data-slot="form-summary"]');
  if (!(element instanceof HTMLElement)) {
    throw new Error("Summary missing");
  }
  return element;
}
export function summaryRows() {
  return summary().querySelectorAll("li");
}
