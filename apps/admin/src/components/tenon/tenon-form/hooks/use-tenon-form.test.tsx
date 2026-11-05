// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { act, useEffect } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { TenonForm } from "../tenon-form.tsx";
import type { TenonManagedSubmitMeta } from "../types/tenon-form-feedback.types.ts";
import { useTenonFormFeedback } from "./use-tenon-form-feedback.ts";
import { useTenonFormFields } from "./use-tenon-form-fields.tsx";
import { useTenonForm } from "./use-tenon-form.ts";

type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends <Value>() => Value extends Right ? 1 : 2
    ? true
    : false;
type Assert<Value extends true> = Value;

type Draft = {
  profile: { name: string; birthday?: Date };
  budget: number | null;
  rows: { amount: number }[];
  localOnly: boolean;
};
const businessSubmitMeta: { origin: "wizard" } = { origin: "wizard" };
const defaults: Draft = { profile: { name: "" }, budget: null, rows: [], localOnly: false };

// A real managed consumer keeps the full model, every native validator slot and its listeners.
export function ManagedConsumer() {
  const form = useTenonForm({
    defaultValues: defaults,
    onSubmitMeta: businessSubmitMeta,
    errorFields: { EMAIL_TAKEN: "profile.name" },
    validators: {
      onMount: ({ value }) => {
        const model: Assert<Equal<typeof value, Draft>> = true;
        void model;
        return value.profile.name ? undefined : "mount";
      },
      onChange: ({ value }) => (value.localOnly ? undefined : "change"),
      onChangeAsync: async ({ value, signal }) =>
        signal.aborted || value.budget === null ? "async-change" : undefined,
      onBlur: ({ value }) => (value.rows.length ? undefined : "blur"),
      onBlurAsync: async ({ value }) => (value.profile.birthday ? undefined : "async-blur"),
      onSubmit: ({ value }) =>
        value.localOnly ? undefined : { fields: { "profile.name": "submit" } },
      onSubmitAsync: async ({ value }) => (value.rows[0]?.amount ? undefined : "async-submit"),
      onDynamic: ({ value }) => (value.localOnly ? undefined : "dynamic"),
      onDynamicAsync: async ({ value }) => (value.profile.name ? undefined : "async-dynamic"),
    },
    listeners: {
      onSubmit: ({ formApi, meta }) => {
        const full: Assert<Equal<typeof formApi.state.values, Draft>> = true;
        const origin: "wizard" = meta.data.origin;
        // @ts-expect-error N01 opted-in metadata moves business properties under data
        void meta.origin;
        void [full, origin];
      },
    },
    onSubmit: async ({ value, meta, formApi }) => {
      const full: Assert<Equal<typeof value, Draft>> = true;
      const exact: Assert<Equal<typeof meta, TenonManagedSubmitMeta<{ origin: "wizard" }>>> = true;
      formApi.getFieldValue("profile.birthday")?.toISOString();
      meta.reportFailure(new Error("special"));
      // @ts-expect-error N02 business metadata keeps its exact literal
      const other: "other" = meta.data.origin;
      void [full, exact, other];
    },
  });
  // The returned native form carries the managed metadata as its SubmitMeta.
  const native: Assert<
    Equal<
      NonNullable<typeof form.options.onSubmitMeta>,
      TenonManagedSubmitMeta<{ origin: "wizard" }>
    >
  > = true;
  const { TenonFormItem, TenonFormInput } = useTenonFormFields(form);
  const item = (
    <TenonFormItem name="profile.birthday" label="Birthday">
      {({ field, controlProps, errors }) => {
        type Meta = NonNullable<typeof field.form.options.onSubmitMeta>;
        const exact: Assert<Equal<Meta, TenonManagedSubmitMeta<{ origin: "wizard" }>>> = true;
        const birthday: Date | undefined = field.state.value;
        const structured: Assert<Equal<typeof errors, readonly unknown[]>> = true;
        void [exact, birthday, controlProps, structured];
        return null;
      }}
    </TenonFormItem>
  );
  const input = <TenonFormInput name="profile.name" label="Name" />;
  // @ts-expect-error N03 kit members retain their value kinds under managed options
  const invalidInput = <TenonFormInput name="budget" label="Budget" />;
  form.setFieldValue("budget", 2);
  // @ts-expect-error N04 the numeric budget rejects a string
  form.setFieldValue("budget", "2");
  // @ts-expect-error N05 exact model paths reject an unknown field
  form.getFieldValue("profile.missing");
  void native;
  return (
    <TenonForm form={form}>
      {item}
      {input}
      {invalidInput}
      <form.Field name="profile.name">
        {(field) => {
          type Meta = NonNullable<typeof field.form.options.onSubmitMeta>;
          const exact: Assert<Equal<Meta, TenonManagedSubmitMeta<{ origin: "wizard" }>>> = true;
          // @ts-expect-error N06 native render fields see the managed metadata shape
          void field.form.options.onSubmitMeta?.origin;
          void exact;
          return null;
        }}
      </form.Field>
    </TenonForm>
  );
}

export function NoMetaConsumer() {
  return useTenonForm({
    defaultValues: { name: "", enabled: false },
    onSubmit: ({ value, meta }) => {
      const data: Assert<Equal<typeof meta.data, undefined>> = true;
      // @ts-expect-error N07 absent business metadata exposes no properties
      void meta.data.origin;
      value.name.toUpperCase();
      meta.reportFailure("failure");
      void data;
    },
  });
}

export function InvalidMappingConsumer() {
  useTenonForm({
    defaultValues: defaults,
    // @ts-expect-error N08 mapping targets must be real model fields
    errorFields: { EMAIL_TAKEN: "profile.missing" },
  });
  return useTenonForm({
    defaultValues: defaults,
    // @ts-expect-error N09 mapping keys must be registered semantic error codes
    errorFields: { NOT_A_CODE: "profile.name" },
  });
}

const schema = z.object({ name: z.string(), date: z.date(), localOnly: z.boolean() });
export function SchemaConsumer() {
  const form = useTenonForm({
    defaultValues: { name: "", date: new Date(), localOnly: false },
    validators: { onSubmit: schema },
  });
  const preserved: Assert<
    Equal<NonNullable<typeof form.options.validators>["onSubmit"], typeof schema | undefined>
  > = true;
  form.getFieldValue("date").toISOString();
  void preserved;
  return form;
}

export function IncompleteSchemaConsumer() {
  return useTenonForm({
    defaultValues: { name: "", localOnly: false },
    // @ts-expect-error N10 the complete model still constrains validator schemas
    validators: { onSubmit: z.object({ name: z.string() }) },
  });
}

export function PlainNativeConsumer() {
  const form = useForm({
    defaultValues: defaults,
    onSubmitMeta: businessSubmitMeta,
    onSubmit: ({ meta }) => {
      const origin: "wizard" = meta.origin;
      // @ts-expect-error N11 ordinary native metadata has no managed reporter
      meta.reportFailure("failure");
      void origin;
    },
  });
  void form.handleSubmit({ origin: "wizard" });
  // @ts-expect-error N12 ordinary native metadata stays exact
  void form.handleSubmit({ origin: "other" });
  return <TenonForm form={form}>{null}</TenonForm>;
}

type Model = { name: string; email: string };
type Origin = "first" | "second";
type Options = { origin: Origin; boundField: keyof Model };
const DEFAULTS: Model = { name: "Sam", email: "sam@example.test" };
const i18n = createI18n();
const seen: TenonManagedSubmitMeta<{ origin: Origin }>[] = [];
let submitPage: (() => Promise<void>) | undefined;
let root: ReturnType<typeof createRoot> | undefined;

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  seen.length = 0;
  submitPage = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

// Every write is refused as EMAIL_TAKEN, so the current binding decides which field shows it.
function useLatestForm({ origin, boundField }: Options) {
  return useTenonForm({
    defaultValues: DEFAULTS,
    onSubmitMeta: { origin },
    errorFields: { EMAIL_TAKEN: boundField },
    onSubmit: async ({ meta }) => {
      seen.push(meta);
      throw new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN);
    },
  });
}

// A semantic Form whose options change between renders.
function FormPage(options: Options) {
  const form = useLatestForm(options);
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form}>
      <TenonFormInput name="name" label="Name" />
      <TenonFormInput name="email" label="Email" />
      <button type="submit">Save</button>
    </TenonForm>
  );
}

// A page-owned form rendered without TenonForm, submitting through useTenonFormFeedback.
function InlinePage(options: Options) {
  const form = useLatestForm(options);
  const feedback = useTenonFormFeedback(form);
  const { submit } = feedback;
  useEffect(() => {
    submitPage = submit;
  }, [submit]);
  return (
    <>
      {(["name", "email"] as const).map((name) => (
        <form.Field key={name} name={name}>
          {(field) => (
            <output data-errors={name}>
              {feedback
                .getFieldErrors(field)
                .map((error) => (error instanceof TenonRemoteException ? error.code : "other"))
                .join(",")}
            </output>
          )}
        </form.Field>
      ))}
    </>
  );
}

async function render(element: ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  if (!root) {
    root = createRoot(document.body.appendChild(document.createElement("div")));
  }
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>));
}
// Awaits an action, such as a whole submit, and lets React commit the Form's effects.
async function run(action: () => unknown) {
  await act(async () => {
    await action();
  });
}
// Lets the native submit and the business callback run until the assertion holds.
async function settle(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}
function fieldError(name: keyof Model) {
  return document
    .querySelector(`input[name="${name}"]`)
    ?.closest("[data-form-field]")
    ?.querySelector('[data-slot="field-error"]')?.textContent;
}
function save() {
  const button = document.querySelector('button[type="submit"]');
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error("Save missing");
  }
  return run(() => button.click());
}

it("gives a TenonForm submit the latest committed onSubmitMeta and errorFields", async () => {
  await render(<FormPage origin="first" boundField="email" />);
  await save();
  await settle(() => expect(fieldError("email")).toBe(i18n.t("errors.emailTaken")));
  expect(seen.map((meta) => meta.data)).toStrictEqual([{ origin: "first" }]);
  expect(fieldError("name")).toBeUndefined();
  await render(<FormPage origin="second" boundField="name" />);
  await save();
  await settle(() => expect(fieldError("name")).toBe(i18n.t("errors.emailTaken")));
  expect(seen.map((meta) => meta.data)).toStrictEqual([{ origin: "first" }, { origin: "second" }]);
  expect(fieldError("email")).toBeUndefined();
  // Each attempt still receives its own metadata object.
  expect(seen[1]).not.toBe(seen[0]);
});

it("gives a useTenonFormFeedback submit the latest committed onSubmitMeta and errorFields", async () => {
  await render(<InlinePage origin="first" boundField="email" />);
  await run(() => submitPage?.());
  expect(seen.map((meta) => meta.data)).toStrictEqual([{ origin: "first" }]);
  expect(document.querySelector('[data-errors="email"]')?.textContent).toBe("EMAIL_TAKEN");
  await render(<InlinePage origin="second" boundField="name" />);
  await run(() => submitPage?.());
  expect(seen.map((meta) => meta.data)).toStrictEqual([{ origin: "first" }, { origin: "second" }]);
  expect(document.querySelector('[data-errors="name"]')?.textContent).toBe("EMAIL_TAKEN");
  expect(document.querySelector('[data-errors="email"]')?.textContent).toBe("");
});

it("passes exactly undefined data to a managed attempt without business metadata", async () => {
  const metas: TenonManagedSubmitMeta<undefined>[] = [];
  function Page() {
    const form = useTenonForm({
      defaultValues: DEFAULTS,
      onSubmit: ({ meta }) => {
        metas.push(meta);
      },
    });
    const { submit } = useTenonFormFeedback(form);
    useEffect(() => {
      submitPage = submit;
    }, [submit]);
    return null;
  }
  await render(<Page />);
  await run(() => submitPage?.());
  expect(metas).toHaveLength(1);
  expect(metas[0]).toHaveProperty("data", undefined);
});
