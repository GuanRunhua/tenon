import { useForm } from "@tanstack/react-form";
import { expect, it } from "vite-plus/test";
import { z } from "zod";

import { useTenonFormFields } from "./use-tenon-form-fields.tsx";

type NamedModel = {
  channel: "email" | "sms" | null;
  count: 0 | 1;
  active: boolean;
  maybe?: false | true;
  nested: { plan: "free" | "paid" | null };
  object: { id: string };
  items: string[];
  absent: null;
  note: string;
  left: "common" | "left" | null;
  right: "common" | "right" | null;
  unknownValue: unknown;
};
const namedDefaults: NamedModel = {
  channel: null,
  count: 0,
  active: false,
  nested: { plan: "free" },
  object: { id: "x" },
  items: [],
  absent: null,
  note: "",
  left: null,
  right: null,
  unknownValue: {},
};
const schema = z.object({
  mode: z.enum(["a", "b"]).nullable(),
  visible: z.boolean(),
  nested: z.object({ n: z.union([z.literal(0), z.literal(1)]).optional() }),
});
const schemaDefaults: z.infer<typeof schema> = { mode: null, visible: false, nested: {} };
// Complete models retain native callbacks and reject unsafe paths, options and nullable clears.
export function SourceConsumer({
  dynamicName,
  nullableName,
}: {
  dynamicName: "channel" | "count";
  nullableName: "left" | "right";
}) {
  const inline = useForm({
    defaultValues: { flag: false, number: 0, text: "", nested: { flag: true } },
  });
  const named = useForm({ defaultValues: namedDefaults });
  const derived = useForm({ defaultValues: schemaDefaults, validators: { onSubmit: schema } });
  const { TenonFormRadioGroup: InlineRadio } = useTenonFormFields(inline);
  const {
    TenonFormRadioGroup: NamedRadio,
    TenonFormInput,
    TenonFormSelect,
  } = useTenonFormFields(named);
  const { TenonFormRadioGroup: DerivedRadio } = useTenonFormFields(derived);
  return (
    <>
      <InlineRadio
        name="number"
        label="Number"
        options={[
          { value: 0, label: "Zero" },
          { value: 1, label: "One" },
        ]}
        validators={{
          onChange: ({ value, fieldApi }) => {
            const n: number = value;
            const same: number = fieldApi.state.value;
            return n === same ? undefined : "bad";
          },
        }}
      />
      <InlineRadio name="nested.flag" label="Flag" options={[{ value: false, label: "No" }]} />
      <NamedRadio
        name="channel"
        label="Channel"
        allowClear
        optionStyle="segment"
        variant="filled"
        options={[
          { value: "email", label: <b>Email</b> },
          { value: "sms", label: "SMS" },
        ]}
        validators={{
          onBlur: ({ value }) => {
            const exact: "email" | "sms" | null = value;
            return exact === "sms" ? "bad" : undefined;
          },
        }}
        listeners={{
          onChange: ({ value, fieldApi }) => {
            const exact: "email" | "sms" | null = value;
            const same: typeof exact = fieldApi.state.value;
            void same;
          },
        }}
        slotProps={{
          control: {
            onValueChange: (value, details) => {
              const exact: "email" | "sms" | null = value;
              void exact;
              details.cancel();
            },
          },
        }}
        renderReadOnly={({ value, name }) => {
          const exact: "email" | "sms" | null = value;
          const path: "channel" = name;
          return `${path}:${exact}`;
        }}
      />
      <NamedRadio
        name="nested.plan"
        label="Plan"
        options={[{ value: "paid", label: "Paid" }]}
        allowClear
      />
      <NamedRadio name="maybe" label="Optional" options={[{ value: true, label: "Yes" }]} />
      <NamedRadio
        name="active"
        label="Active"
        options={[
          { value: true, label: "Yes" },
          { value: false, label: "No" },
        ]}
        allowClear={false}
      />
      <DerivedRadio name="mode" label="Mode" options={[{ value: "b", label: "B" }]} allowClear />
      <DerivedRadio
        name="nested.n"
        label="Nested optional"
        options={[{ value: 0, label: "Zero" }]}
        validators={{
          onChange: ({ value }) => {
            const exact: 0 | 1 | undefined = value;
            return exact === 1 ? "bad" : undefined;
          },
        }}
      />
      <NamedRadio
        name={nullableName}
        label="Dynamic compatible names"
        allowClear
        options={[{ value: "common", label: "Common" }]}
      />
      {/* @ts-expect-error one possible name is not nullable */}
      <NamedRadio name={dynamicName} label="Bad" allowClear options={[]} />
      {/* @ts-expect-error option must be writable for every possible name */}
      <NamedRadio name={dynamicName} label="Bad" options={[{ value: "email", label: "Email" }]} />
      {/* @ts-expect-error this option is not shared by both nullable names */}
      <NamedRadio name={nullableName} label="Bad" options={[{ value: "left", label: "Left" }]} />
      {/* @ts-expect-error unknown leaf is not a primitive field */}
      <NamedRadio name="unknownValue" label="Bad" options={[]} />
      <TenonFormInput name="note" label="Note" />
      <TenonFormSelect
        name="channel"
        label="Existing sibling"
        options={[{ value: "email", label: "Email" }]}
      />
      {/* @ts-expect-error wrong literal value */}
      <NamedRadio name="channel" label="Bad" options={[{ value: "push", label: "Push" }]} />
      {/* @ts-expect-error nonnullable clear */}
      <NamedRadio name="count" label="Bad" options={[{ value: 0, label: "Zero" }]} allowClear />
      {/* @ts-expect-error optional is not nullable */}
      <NamedRadio name="maybe" label="Bad" options={[{ value: true, label: "Yes" }]} allowClear />
      {/* @ts-expect-error objects are not scalar radio fields */}
      <NamedRadio name="object" label="Bad" options={[]} />
      {/* @ts-expect-error arrays are not scalar radio fields */}
      <NamedRadio name="items" label="Bad" options={[]} />
      {/* @ts-expect-error absence-only leaf */}
      <NamedRadio name="absent" label="Bad" options={[]} />
      {/* @ts-expect-error unknown path */}
      <NamedRadio name="missing" label="Bad" options={[]} />
      {/* @ts-expect-error model value type mismatch */}
      <NamedRadio name="count" label="Bad" options={[{ value: "0", label: "Zero" }]} />
      {/* @ts-expect-error no object variant */}
      <NamedRadio name="active" label="Bad" options={[]} variant={{ optionStyle: "segment" }} />
      <NamedRadio
        name="channel"
        label="Bad"
        options={[]}
        slotProps={{
          control: {
            // @ts-expect-error callback exact value
            onValueChange: (value: number) => {
              void value;
            },
          },
        }}
      />
      <NamedRadio
        name="channel"
        label="Bad"
        options={[]}
        slotProps={{
          control: {
            // @ts-expect-error owned native value cannot be overridden
            value: "email",
          },
        }}
      />
      <NamedRadio
        name="count"
        label="Bad"
        options={[]}
        validators={{
          onChange: ({ value }) => {
            // @ts-expect-error native validator model is exact
            const wrong: string = value;
            return wrong;
          },
        }}
      />
    </>
  );
}

it("retains compile-only full-model radio consumers and active negative controls", () => {
  expect(SourceConsumer).toBeTypeOf("function");
});
