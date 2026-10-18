import { useForm } from "@tanstack/react-form";
import { useRef } from "react";
import { expect, it } from "vite-plus/test";
import { z } from "zod";

import { TenonStepsForm } from "./tenon-steps-form.tsx";
import type { TenonFormStep, TenonStepsFormHandle } from "./tenon-steps-form.tsx";

type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends <Value>() => Value extends Right ? 1 : 2
    ? true
    : false;
type Assert<Value extends true> = Value;

type Draft = {
  profile: { name: string; email: string | null; birthday?: Date };
  agreed: boolean;
  budget: number | null;
  rows: { amount: number; label?: string }[];
  pair: [string, number];
  address?: { city: string };
  localOnly: { expanded: boolean };
};
type Saved = { recordId: number; createdAt: Date };
const defaults: Draft = {
  profile: { name: "", email: null },
  agreed: false,
  budget: null,
  rows: [{ amount: 1 }],
  pair: ["", 0],
  localOnly: { expanded: true },
};

// A pre-existing fully configured native instance supplies the entire model and option types.
export function NamedModelConsumer() {
  const reference = useRef<TenonStepsFormHandle<Saved>>(null);
  const form = useForm({
    defaultValues: defaults,
    onSubmitMeta: { origin: "wizard" as const },
    validators: {
      onMount: ({ value }) => (value.profile.name ? undefined : "mount"),
      onChange: ({ value }) => (value.agreed ? undefined : "change"),
      onChangeAsync: async ({ value, signal }) =>
        signal.aborted || value.budget === null ? "async-change" : undefined,
      onBlur: ({ value }) => (value.rows.length ? undefined : "blur"),
      onBlurAsync: async ({ value }) => (value.pair[0] ? undefined : "async-blur"),
      onSubmit: ({ value }) =>
        value.profile.email ? undefined : { fields: { "profile.email": "submit" } },
      onSubmitAsync: async ({ value }) => (value.address?.city ? undefined : "async-submit"),
      onDynamic: ({ value }) => (value.localOnly.expanded ? undefined : "dynamic"),
      onDynamicAsync: async ({ value }) => (value.rows[0]?.amount ? undefined : "async-dynamic"),
    },
    listeners: {
      onChange: ({ formApi }) => {
        formApi.getFieldValue("profile.name").toUpperCase();
      },
      onBlur: ({ formApi }) => {
        formApi.getFieldValue("rows[0].amount").toFixed();
      },
      onSubmit: ({ formApi, meta }) => {
        const origin: "wizard" = meta.origin;
        const values: Assert<Equal<typeof formApi.state.values, Draft>> = true;
        void [origin, values];
      },
    },
    onSubmit: async ({ value, meta }) => {
      const model: Assert<Equal<typeof value, Draft>> = true;
      const origin: "wizard" = meta.origin;
      // Capture the receipt before the API await; no native onSubmit wrapper is needed.
      const acknowledge = reference.current?.prepareSuccess();
      if (acknowledge) {
        await acknowledge({ recordId: 8, createdAt: new Date() });
        await acknowledge();
        // @ts-expect-error N01: a business result ID stays numeric.
        await acknowledge({ recordId: "8", createdAt: new Date() });
      }
      void [model, origin];
    },
  });

  // Native methods still accept the full model, exact field paths and selected submit metadata.
  form.setFieldValue("profile.birthday", new Date());
  form.setFieldValue("rows[0].amount", 2);
  void form.handleSubmit({ origin: "wizard" });
  // @ts-expect-error N02: native metadata is not broadened by the Step API.
  void form.handleSubmit({ origin: "other" });
  // @ts-expect-error N03: native field writes retain the original value type.
  form.setFieldValue("budget", "2");
  // @ts-expect-error N04: native exact paths remain constrained.
  form.getFieldValue("profile.missing");

  const detached = [
    {
      id: "first",
      title: "First",
      fields: ["profile.name", "rows[0].amount", "localOnly.expanded"],
      render: ({ values }) => values.profile.name,
    },
    {
      id: "second",
      title: "Second",
      fields: ["profile.email", "pair[1]", "address.city"],
      render: ({ values }) => values.profile.email,
    },
    { id: "confirm", title: "Confirm", render: ({ values }) => values.budget },
  ] satisfies readonly TenonFormStep<typeof form.state.values>[];

  return (
    <>
      <TenonStepsForm
        form={form}
        ref={reference}
        steps={detached}
        stepperOrientation="vertical"
        layout="horizontal"
        labelWidth="auto"
        labelAlign="right"
        variant="outlined"
        size="small"
        labelWrap="ellipsis"
        hasColon={false}
        requiredMark="optional"
        date={{ format: "yyyy-MM-dd", timeZone: "UTC" }}
        select={{ virtual: false }}
        cascader={{ showSearch: false }}
        upload={{ maxFileCount: 3, concurrency: 2 }}
        description={{ type: "text", position: "control-block-end" }}
        id="typed-steps"
        aria-label="Typed workflow"
        renderActions={(actions) => {
          const model: Assert<Equal<typeof actions.values, Draft>> = true;
          const next: Promise<boolean> = actions.next();
          const previous: boolean = actions.previous();
          const jump: Promise<boolean> = actions.goTo("first");
          const submit: Promise<void> = actions.submit();
          const reset: boolean = actions.reset();
          const pending: boolean = actions.isChecking || actions.isSubmitting;
          const receipt = actions.prepareSuccess();
          if (receipt) {
            void receipt({ recordId: 3, createdAt: new Date() });
            // @ts-expect-error N05: the action context preserves Result from the typed ref.
            void receipt({ recordId: 3, createdAt: "today" });
          }
          // @ts-expect-error N06: guarded navigation takes a stable string ID.
          void actions.goTo(1);
          // @ts-expect-error N07: reset cannot silently accept replacement defaults.
          actions.reset(defaults);
          // @ts-expect-error N08: action values keep model nullability.
          actions.values.profile.email.toUpperCase();
          void [model, next, previous, jump, submit, reset, pending];
          return actions.currentStepId;
        }}
        renderSuccess={({ values, result, reset }) => {
          const model: Assert<Equal<typeof values, Draft>> = true;
          const output: Assert<Equal<typeof result, Saved | undefined>> = true;
          result?.createdAt.toISOString();
          // @ts-expect-error N09: optional results must be narrowed before use.
          result.recordId.toFixed();
          // @ts-expect-error N10: submitted values retain full nested types.
          values.budget.toUpperCase();
          reset();
          void [model, output];
          return values.profile.name;
        }}
        onSuccess={async ({ values, result }) => {
          const model: Assert<Equal<typeof values, Draft>> = true;
          const output: Assert<Equal<typeof result, Saved | undefined>> = true;
          result?.recordId.toFixed();
          // @ts-expect-error N11: business results do not gain arbitrary properties.
          void result?.missing;
          void [model, output];
        }}
      />
      <TenonStepsForm
        form={form}
        steps={[
          {
            id: "inline",
            title: "Inline",
            fields: ["profile.name", "rows[0].amount"],
            render: ({ values }) => {
              const full: Assert<Equal<typeof values, Draft>> = true;
              void full;
              // @ts-expect-error N12: inline render values cannot acquire nonexistent fields.
              void values.profile.missing;
              return values.profile.birthday?.toISOString();
            },
          },
        ]}
      />
      <TenonStepsForm
        form={form}
        // @ts-expect-error N13: a nonexistent deep field cannot widen Model.
        steps={[{ id: "bad", title: "Bad", fields: ["profile.missing"], render: () => null }]}
      />
      {/* @ts-expect-error N14: only the two accepted directions are public. */}
      <TenonStepsForm form={form} stepperOrientation="diagonal" steps={detached} />
      {/* @ts-expect-error N15: the native Form instance remains required. */}
      <TenonStepsForm form={{ state: { values: defaults } }} steps={detached} />
      <TenonStepsForm
        form={form}
        steps={detached}
        // @ts-expect-error N16: success callbacks cannot contradict the supplied complete model.
        onSuccess={({ values }: { values: { profile: { name: number } } }) => {
          void values;
        }}
      />
    </>
  );
}

// Anonymous inline defaults must not require a repeated model generic or named annotation.
export function InlineDefaultsConsumer() {
  const form = useForm({
    defaultValues: { profile: { name: "", email: "" }, choices: ["a"], uiOnly: false },
  });
  const reference = useRef<TenonStepsFormHandle>(null);
  return (
    <TenonStepsForm
      form={form}
      ref={reference}
      steps={[
        {
          id: "one",
          title: "One",
          fields: ["profile.name", "choices[0]"],
          render: ({ values }) => {
            const shape: Assert<
              Equal<
                typeof values,
                { profile: { name: string; email: string }; choices: string[]; uiOnly: boolean }
              >
            > = true;
            // @ts-expect-error N17: full inline values do not become any.
            values.uiOnly.toUpperCase();
            // @ts-expect-error N18: unknown paths do not appear in anonymous models.
            void values.unknown;
            void shape;
            return values.profile.email;
          },
        },
        {
          id: "confirm",
          title: "Confirm",
          fields: [],
          render: ({ values }) => values.choices.join(","),
        },
      ]}
      onSuccess={({ result }) => {
        const noResult: Assert<Equal<typeof result, undefined>> = true;
        // @ts-expect-error N19: omitted Result does not become any.
        void result.recordId;
        void noResult;
      }}
      renderActions={({ prepareSuccess }) => {
        const acknowledge = prepareSuccess();
        void acknowledge?.();
        // @ts-expect-error N20: a no-result handle does not admit an unknown payload.
        void acknowledge?.({ recordId: 1 });
        return null;
      }}
    />
  );
}

const schema = z.object({ name: z.string(), date: z.date(), note: z.string().optional() });
type SchemaDraft = z.infer<typeof schema> & { localOnly: boolean };
const schemaDefaults: SchemaDraft = { name: "", date: new Date(), localOnly: false };

// A full-model validator includes local fields; business submission selects its own payload.
export function SchemaConsumer() {
  const modelSchema = schema.extend({ localOnly: z.boolean() });
  const form = useForm({
    defaultValues: schemaDefaults,
    validators: { onChange: modelSchema, onSubmit: modelSchema },
  });
  // @ts-expect-error N23: native model validation cannot silently omit a required local field.
  useForm({ defaultValues: schemaDefaults, validators: { onSubmit: schema } });
  return (
    <TenonStepsForm
      form={form}
      steps={[
        {
          id: "data",
          title: "Data",
          fields: ["name", "date", "localOnly"],
          render: ({ values }) => {
            const complete: Assert<Equal<typeof values, SchemaDraft>> = true;
            // @ts-expect-error N21: schema validation does not transform Date into a string.
            values.date.toUpperCase();
            // @ts-expect-error N22: the UI-only field stays boolean, not schema-stripped unknown.
            values.localOnly.toFixed();
            void complete;
            return values.date.toISOString();
          },
        },
      ]}
    />
  );
}

it("retains full native source consumers", () => {
  expect(NamedModelConsumer).toBeTypeOf("function");
  expect(InlineDefaultsConsumer).toBeTypeOf("function");
});
