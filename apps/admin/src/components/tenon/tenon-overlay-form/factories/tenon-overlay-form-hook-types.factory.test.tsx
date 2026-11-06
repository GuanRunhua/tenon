// Type-level consumers of the overlay form hooks; tsc checks them, and the test keeps them live.
import { useForm, useSelector } from "@tanstack/react-form";
import { expect, it } from "vite-plus/test";
import { z } from "zod";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { useTenonDrawerForm } from "#/components/tenon/tenon-drawer-form/hooks/use-tenon-drawer-form.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type { TenonManagedSubmitMeta } from "#/components/tenon/tenon-form/types/tenon-form-feedback.types.ts";

import type { TenonOverlayFormBinding } from "../types/tenon-overlay-form.types.ts";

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
