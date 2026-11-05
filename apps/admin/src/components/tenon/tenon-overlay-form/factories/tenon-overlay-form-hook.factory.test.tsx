// @vitest-environment jsdom
import { useForm, useSelector } from "@tanstack/react-form";
import { StrictMode, act, useEffect } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { useTenonDrawerForm } from "#/components/tenon/tenon-drawer-form/hooks/use-tenon-drawer-form.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { useTenonFormScope } from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import type {
  TenonFormScope,
  TenonFormSubmitStatus,
} from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { TenonManagedSubmitMeta } from "#/components/tenon/tenon-form/types/tenon-form-feedback.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import type { TenonOverlayFormBinding } from "../types/tenon-overlay-form.types.ts";
import { findOverlayForm } from "../utils/overlay-form-registry.util.ts";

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

// Stand-ins for TenonDialogForm and TenonDrawerForm with the accepted-form props they declare.
function DialogContainer<Model>(_props: TenonOverlayFormBinding<Model, "dialog">) {
  return null;
}
function DrawerContainer<Model>(_props: TenonOverlayFormBinding<Model, "drawer">) {
  return null;
}

// A real dialog consumer keeps the full model, every native validator slot, its listeners and the
// managed metadata, and reads the form at wrapper level like a page form.
export function ManagedDialogConsumer() {
  const form = useTenonDialogForm({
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
      // An explicit false keeps the overlay open.
      return value.localOnly ? false : undefined;
    },
  });
  // The returned native form carries the managed metadata as its SubmitMeta.
  const native: Assert<
    Equal<
      NonNullable<typeof form.options.onSubmitMeta>,
      TenonManagedSubmitMeta<{ origin: "wizard" }>
    >
  > = true;
  const budget: number | null = useSelector(form.store, (state) => state.values.budget);
  const { TenonFormItem, TenonFormInput } = useTenonFormFields(form);
  const item = (
    <TenonFormItem name="profile.birthday" label="Birthday">
      {({ field }) => {
        type Meta = NonNullable<typeof field.form.options.onSubmitMeta>;
        const exact: Assert<Equal<Meta, TenonManagedSubmitMeta<{ origin: "wizard" }>>> = true;
        const birthday: Date | undefined = field.state.value;
        void [exact, birthday];
        return null;
      }}
    </TenonFormItem>
  );
  const input = <TenonFormInput name="profile.name" label="Name" />;
  // @ts-expect-error N03 kit members retain their value kinds on an overlay form
  const invalidInput = <TenonFormInput name="budget" label="Budget" />;
  // @ts-expect-error N04 kit members reject an unknown field
  const missingInput = <TenonFormInput name="profile.missing" label="Missing" />;
  form.setFieldValue("budget", 2);
  // @ts-expect-error N05 the numeric budget rejects a string
  form.setFieldValue("budget", "2");
  // @ts-expect-error N06 exact model paths reject an unknown field
  form.getFieldValue("profile.missing");
  void [native, budget];
  return (
    <>
      <TenonForm form={form}>
        {item}
        {input}
        {invalidInput}
        {missingInput}
      </TenonForm>
      <DialogContainer form={form} />
      <DialogContainer form={form} readOnly />
      {/* @ts-expect-error N07 a dialog form never fits a drawer */}
      <DrawerContainer form={form} />
    </>
  );
}

export function NoMetaDrawerConsumer() {
  const form = useTenonDrawerForm({
    defaultValues: { name: "", enabled: false },
    onSubmit: ({ value, meta }) => {
      const data: Assert<Equal<typeof meta.data, undefined>> = true;
      // @ts-expect-error N08 absent business metadata exposes no properties
      void meta.data.origin;
      value.name.toUpperCase();
      meta.reportFailure("failure");
      void data;
    },
  });
  return (
    <>
      <DrawerContainer form={form} />
      {/* @ts-expect-error N09 a drawer form never fits a dialog */}
      <DialogContainer form={form} />
    </>
  );
}

// A form created without onSubmit only fits a whole-form readOnly overlay.
export function ReadOnlyConsumer() {
  const form = useTenonDialogForm({ defaultValues: defaults });
  const explicit = useTenonDialogForm({ defaultValues: defaults, onSubmit: undefined });
  const withMeta = useTenonDrawerForm({
    defaultValues: defaults,
    onSubmitMeta: businessSubmitMeta,
  });
  const meta: Assert<
    Equal<
      NonNullable<typeof withMeta.options.onSubmitMeta>,
      TenonManagedSubmitMeta<{ origin: "wizard" }>
    >
  > = true;
  void meta;
  return (
    <>
      <DialogContainer form={form} readOnly />
      <DialogContainer form={explicit} readOnly />
      <DrawerContainer form={withMeta} readOnly />
      {/* @ts-expect-error N10 an overlay without onSubmit must be whole-form readOnly */}
      <DialogContainer form={form} />
      {/* @ts-expect-error N11 an overlay without onSubmit cannot turn readOnly off */}
      <DialogContainer form={form} readOnly={false} />
      {/* @ts-expect-error N12 the readOnly requirement holds with business metadata too */}
      <DrawerContainer form={withMeta} />
    </>
  );
}

export function OptionalSubmitConsumer({ onSave }: { onSave?: () => void }) {
  return useTenonDialogForm({
    defaultValues: defaults,
    // @ts-expect-error N13 an editable overlay needs a definite onSubmit, not a possibly absent one
    onSubmit: onSave,
  });
}

export function InvalidMappingConsumer() {
  useTenonDialogForm({
    defaultValues: defaults,
    // @ts-expect-error N14 mapping targets must be real model fields
    errorFields: { EMAIL_TAKEN: "profile.missing" },
    onSubmit: () => undefined,
  });
  return useTenonDrawerForm({
    defaultValues: defaults,
    // @ts-expect-error N15 mapping keys must be registered semantic error codes
    errorFields: { NOT_A_CODE: "profile.name" },
    onSubmit: () => undefined,
  });
}

const schema = z.object({ name: z.string(), date: z.date(), localOnly: z.boolean() });
export function SchemaConsumer() {
  const form = useTenonDialogForm({
    defaultValues: { name: "", date: new Date(), localOnly: false },
    validators: { onSubmit: schema },
    onSubmit: ({ value }) => value.date.toISOString(),
  });
  const preserved: Assert<
    Equal<NonNullable<typeof form.options.validators>["onSubmit"], typeof schema | undefined>
  > = true;
  form.getFieldValue("date").toISOString();
  void preserved;
  return form;
}

export function IncompleteSchemaConsumer() {
  return useTenonDrawerForm({
    defaultValues: { name: "", localOnly: false },
    // @ts-expect-error N16 the complete model still constrains validator schemas
    validators: { onSubmit: z.object({ name: z.string() }) },
    onSubmit: () => undefined,
  });
}

// Neither a plain native form nor a page form with managed feedback is an overlay form.
export function PageFormConsumer() {
  const plain = useForm({ defaultValues: defaults, onSubmit: () => undefined });
  const managed = useTenonForm({ defaultValues: defaults, onSubmit: () => undefined });
  return (
    <>
      <TenonForm form={plain}>{null}</TenonForm>
      <TenonForm form={managed}>{null}</TenonForm>
      {/* @ts-expect-error N17 a plain native form never fits a dialog */}
      <DialogContainer form={plain} />
      {/* @ts-expect-error N18 nor a readOnly drawer */}
      <DrawerContainer form={plain} readOnly />
      {/* @ts-expect-error N19 a managed page form never fits a dialog */}
      <DialogContainer form={managed} />
      {/* @ts-expect-error N20 nor a readOnly drawer */}
      <DrawerContainer form={managed} readOnly />
    </>
  );
}

it("retains full overlay consumers", () => {
  expect(ManagedDialogConsumer).toBeTypeOf("function");
  expect(NoMetaDrawerConsumer).toBeTypeOf("function");
  expect(ReadOnlyConsumer).toBeTypeOf("function");
  expect(PageFormConsumer).toBeTypeOf("function");
});

type Model = { name: string; email: string };
type Submission = {
  value: Model;
  meta: TenonManagedSubmitMeta<undefined>;
  formApi: { reset: () => void };
};
type Respond = (submission: Submission) => unknown;
type PortForm = {
  store: { get: () => { submissionAttempts: number } };
  handleSubmit: () => Promise<void>;
};
const DEFAULTS: Model = { name: "Sam", email: "sam@example.test" };
const i18n = createI18n();
const writes: Model[] = [];
let port: { scope: TenonFormScope; form: PortForm } | undefined;
let root: ReturnType<typeof createRoot> | undefined;

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  port = undefined;
  writes.length = 0;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

// A dialog form whose business onSubmit records the write, then answers as the test asks.
function Harness({ respond }: { respond: Respond }) {
  const form = useTenonDialogForm({
    defaultValues: DEFAULTS,
    errorFields: { EMAIL_TAKEN: "email" },
    onSubmit: (submission) => {
      writes.push(submission.value);
      return respond(submission);
    },
  });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonForm form={form}>
      <TenonFormInput
        name="name"
        label="Name"
        validators={{ onSubmit: ({ value }) => (value ? undefined : "Name required") }}
      />
      <TenonFormInput name="email" label="Email" />
      <ScopePort form={form} />
    </TenonForm>
  );
}

// The Form's scope, which a container submits through, and the native form for raw calls.
function ScopePort({ form }: { form: PortForm }) {
  const scope = useTenonFormScope(form.store);
  useEffect(() => {
    port = { scope, form };
  }, [scope, form]);
  return null;
}

async function render(element: ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  if (!root) {
    root = createRoot(document.body.appendChild(document.createElement("div")));
  }
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>));
}
// Runs an action and lets React commit the Form's effects.
async function run(action: () => unknown) {
  await act(async () => {
    await action();
  });
}
// Lets native validation and the business callback run until the assertion holds.
async function settle(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assertion();
  });
}
function currentPort() {
  if (!port) {
    throw new Error("Form scope missing");
  }
  return port;
}
function outcomes() {
  const registration = findOverlayForm(currentPort().form);
  if (!registration) {
    throw new Error("Overlay registration missing");
  }
  return registration.outcomes;
}
// Submits through the Form's scope, as an owning container does.
async function submitThroughForm() {
  let status: TenonFormSubmitStatus | undefined;
  await run(async () => {
    status = await currentPort().scope.submitWithStatus();
  });
  return status;
}
function control(name: keyof Model) {
  const element = document.querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Control ${name} missing`);
  }
  return element;
}
// Type through the browser setter so React receives a real controlled input event.
async function type(element: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  await run(() => {
    descriptor?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function fieldError(name: keyof Model) {
  return control(name).closest("[data-form-field]")?.querySelector('[data-slot="field-error"]')
    ?.textContent;
}
function emailTaken() {
  return new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN);
}

it("records a completed invocation under the native attempt its submission ran", async () => {
  await render(
    <StrictMode>
      <Harness respond={() => undefined} />
    </StrictMode>,
  );
  expect(await submitThroughForm()).toStrictEqual({ submissionAttempt: 1, isFailed: false });
  expect(writes).toHaveLength(1);
  expect(outcomes().take(1)).toBe("completed");
  // An outcome is read once.
  expect(outcomes().take(1)).toBeUndefined();
});

it("records an explicit false as kept-open, also after a native reset inside onSubmit", async () => {
  await render(
    <Harness
      respond={({ formApi }) => {
        formApi.reset();
        return false;
      }}
    />,
  );
  await type(control("name"), "Alex");
  expect(await submitThroughForm()).toStrictEqual({ submissionAttempt: 1, isFailed: false });
  expect(outcomes().take(1)).toBe("kept-open");
  expect(writes.map(({ name }) => name)).toStrictEqual(["Alex"]);
  expect(control("name").value).toBe("Sam");
  // The native reset restarted the attempt count; the next attempt still reads its own outcome
  // through the latest business callback.
  await render(<Harness respond={() => undefined} />);
  expect(await submitThroughForm()).toStrictEqual({ submissionAttempt: 1, isFailed: false });
  expect(outcomes().take(1)).toBe("completed");
});

it("records a captured server failure, whether thrown or reported by business code", async () => {
  await render(
    <Harness
      respond={() => {
        throw emailTaken();
      }}
    />,
  );
  expect(await submitThroughForm()).toStrictEqual({ submissionAttempt: 1, isFailed: true });
  expect(outcomes().take(1)).toBe("captured-failure");
  expect(fieldError("email")).toBe(i18n.t("errors.emailTaken"));
  // A failure business code reports itself keeps the overlay open even after normal completion.
  await render(
    <Harness
      respond={({ meta }) => {
        meta.reportFailure(emailTaken());
      }}
    />,
  );
  expect(await submitThroughForm()).toStrictEqual({ submissionAttempt: 2, isFailed: true });
  expect(outcomes().take(2)).toBe("captured-failure");
  expect(fieldError("email")).toBe(i18n.t("errors.emailTaken"));
});

it("records an escaped failure when a raw native submission's reporter rethrows it", async () => {
  const failure = new Error("Raw write failed");
  await render(
    <Harness
      respond={() => {
        throw failure;
      }}
    />,
  );
  let rejection: unknown;
  await run(async () => {
    await currentPort()
      .form.handleSubmit()
      .catch((error: unknown) => {
        rejection = error;
      });
  });
  expect(rejection).toBe(failure);
  expect(outcomes().take(1)).toBe("escaped");
  // A raw native call stays native: nothing enters the managed feedback.
  expect(document.querySelector('[data-slot="form-summary"]')?.textContent).toBe("");
});

it("records nothing when validation stops the submission before business code", async () => {
  await render(<Harness respond={() => undefined} />);
  await type(control("name"), "");
  expect(await submitThroughForm()).toStrictEqual({ submissionAttempt: 1, isFailed: true });
  expect(writes).toHaveLength(0);
  expect(outcomes().take(1)).toBeUndefined();
});

it("drops a retired attempt's late failure and reads the newer attempt's own outcome", async () => {
  let rejectFirst: (error: unknown) => void = () => {};
  const responses: Respond[] = [
    () =>
      new Promise((_resolve, reject) => {
        rejectFirst = reject;
      }),
    () => undefined,
  ];
  await render(<Harness respond={(submission) => responses.shift()?.(submission)} />);
  let first: Promise<TenonFormSubmitStatus> | undefined;
  await run(() => {
    first = currentPort().scope.submitWithStatus();
  });
  // Native submit validation runs first, so the write starts a few ticks later.
  await settle(() => expect(writes).toHaveLength(1));
  // A newer attempt retires the pending one.
  expect(await submitThroughForm()).toStrictEqual({ submissionAttempt: 2, isFailed: false });
  expect(outcomes().take(2)).toBe("completed");
  let firstStatus: TenonFormSubmitStatus | undefined;
  await run(async () => {
    rejectFirst(emailTaken());
    firstStatus = await first;
  });
  expect(firstStatus).toStrictEqual({ submissionAttempt: 1, isFailed: false });
  expect(outcomes().take(1)).toBeUndefined();
  expect(fieldError("email")).toBeUndefined();
});

it("drops the completion of an attempt that a Reset retired", async () => {
  let completeFirst: () => void = () => {};
  await render(
    <Harness
      respond={() =>
        new Promise<void>((resolve) => {
          completeFirst = resolve;
        })
      }
    />,
  );
  let pending: Promise<TenonFormSubmitStatus> | undefined;
  await run(() => {
    pending = currentPort().scope.submitWithStatus();
  });
  // Native submit validation runs first, so the write starts a few ticks later.
  await settle(() => expect(writes).toHaveLength(1));
  await run(() => currentPort().scope.reset());
  let status: TenonFormSubmitStatus | undefined;
  await run(async () => {
    completeFirst();
    status = await pending;
  });
  expect(status).toStrictEqual({ submissionAttempt: 1, isFailed: false });
  expect(outcomes().take(1)).toBeUndefined();
});

it("registers each overlay form for its own container kind only", async () => {
  const forms = new Map<"dialog" | "drawer" | "page", { store: object }>();
  function Forms() {
    const dialog = useTenonDialogForm({ defaultValues: DEFAULTS, onSubmit: () => undefined });
    const drawer = useTenonDrawerForm({ defaultValues: DEFAULTS });
    const page = useTenonForm({ defaultValues: DEFAULTS, onSubmit: () => undefined });
    useEffect(() => {
      forms.set("dialog", dialog).set("drawer", drawer).set("page", page);
    }, [dialog, drawer, page]);
    return null;
  }
  // Each form's registration, failing when the form never rendered.
  function registration(name: "dialog" | "drawer" | "page") {
    const form = forms.get(name);
    if (!form) {
      throw new Error(`${name} form missing`);
    }
    return findOverlayForm(form);
  }
  await render(<Forms />);
  expect(registration("dialog")).toStrictEqual({
    kind: "dialog",
    hasSubmit: true,
    outcomes: expect.any(Object),
  });
  expect(registration("drawer")).toStrictEqual({
    kind: "drawer",
    hasSubmit: false,
    outcomes: expect.any(Object),
  });
  expect(registration("page")).toBeUndefined();
});
