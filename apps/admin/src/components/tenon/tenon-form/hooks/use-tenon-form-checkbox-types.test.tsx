import { useForm } from "@tanstack/react-form";
import { expect, it } from "vite-plus/test";
import { z } from "zod";

import { useTenonFormFields } from "./use-tenon-form-fields.tsx";

type Model = {
  channels: ("email" | "sms")[] | null;
  flags?: readonly boolean[];
  mixed: (string | number | boolean)[];
  nested: { values: readonly (0 | 1)[] };
  tuple: [string, string];
  split: string[] | number[];
  object: { id: string }[];
  scalar: string;
  absent: null;
  unknownValue: unknown;
  left: ("common" | "left")[];
  right: ("common" | "right")[];
};
const defaults: Model = {
  channels: null,
  mixed: [],
  nested: { values: [] },
  tuple: ["a", "b"],
  split: [],
  object: [],
  scalar: "",
  absent: null,
  unknownValue: {},
  left: [],
  right: [],
};
const schema = z.object({ values: z.array(z.enum(["a", "b"])).nullable(), note: z.string() });
const derivedDefaults: z.infer<typeof schema> = { values: null, note: "" };
// Compile complete models and native callbacks without broadening any field signature.
export function Consumer({ name }: { name: "left" | "right" }) {
  const inline = useForm({ defaultValues: { values: [0, 1], note: "" } });
  const named = useForm({ defaultValues: defaults });
  const derived = useForm({ defaultValues: derivedDefaults, validators: { onSubmit: schema } });
  const { TenonFormCheckboxGroup: Inline } = useTenonFormFields(inline);
  const {
    TenonFormCheckboxGroup: Named,
    TenonFormInput,
    TenonFormSelect,
  } = useTenonFormFields(named);
  const { TenonFormCheckboxGroup: Derived } = useTenonFormFields(derived);
  return (
    <>
      <Inline
        name="values"
        label="Values"
        options={[{ value: 2, label: "Two" }]}
        validators={{
          onChange: ({ value, fieldApi }) => {
            const exact: number[] = value;
            const same: number[] = fieldApi.state.value;
            return exact.length === same.length ? undefined : "bad";
          },
        }}
      />
      <Named
        name="channels"
        label="Channels"
        options={[{ value: "email", label: <b>Email</b> }]}
        allowClear
        orientation="horizontal"
        listeners={{
          onChange: ({ value, fieldApi }) => {
            const exact: ("email" | "sms")[] | null = value;
            const same: typeof exact = fieldApi.state.value;
            void same;
          },
        }}
        renderReadOnly={({ value, name }) => {
          const exact: ("email" | "sms")[] | null = value;
          const path: "channels" = name;
          return `${path}:${String(exact)}`;
        }}
      />
      <Named
        name="flags"
        label="Flags"
        options={[
          { value: false, label: "False" },
          { value: true, label: "True" },
        ]}
      />
      <Named
        name="mixed"
        label="Mixed"
        options={[
          { value: 0, label: "Zero" },
          { value: false, label: "False" },
          { value: "", label: "Empty" },
        ]}
      />
      <Named name="nested.values" label="Readonly" options={[{ value: 1, label: "One" }]} />
      <Named name={name} label="Dynamic" options={[{ value: "common", label: "Common" }]} />
      <Derived name="values" label="Schema" options={[{ value: "a", label: "A" }]} />
      <TenonFormInput name="scalar" label="Sibling input" />
      <TenonFormSelect
        name="channels"
        label="Sibling select"
        multiple
        options={[{ value: "sms", label: "SMS" }]}
      />
      {/* @ts-expect-error wrong literal */}
      <Named name="channels" label="Bad" options={[{ value: "push", label: "Push" }]} />
      {/* @ts-expect-error wrong primitive type */}
      <Named name="nested.values" label="Bad" options={[{ value: "1", label: "One" }]} />
      {/* @ts-expect-error tuple cannot accept arbitrary length */}
      <Named name="tuple" label="Bad" options={[]} />
      {/* @ts-expect-error incompatible array union */}
      <Named name="split" label="Bad" options={[]} />
      {/* @ts-expect-error objects forbidden */}
      <Named name="object" label="Bad" options={[]} />
      {/* @ts-expect-error scalar forbidden */}
      <Named name="scalar" label="Bad" options={[]} />
      {/* @ts-expect-error absence only */}
      <Named name="absent" label="Bad" options={[]} />
      {/* @ts-expect-error unknown forbidden */}
      <Named name="unknownValue" label="Bad" options={[]} />
      {/* @ts-expect-error wrong path */}
      <Named name="missing" label="Bad" options={[]} />
      {/* @ts-expect-error unsafe dynamic-name option */}
      <Named name={name} label="Bad" options={[{ value: "left", label: "Left" }]} />
      <Named
        name="channels"
        label="Bad"
        options={[]}
        validators={{
          onChange: ({ value }) => {
            // @ts-expect-error native callback remains the exact nullable string array
            const wrong: number[] = value;
            return wrong;
          },
        }}
      />
      {/* @ts-expect-error four string variants unchanged */}
      <Named name="channels" label="Bad" options={[]} variant={{ type: "filled" }} />
    </>
  );
}

it("keeps the public CheckboxGroup consumer type fixture available", () => {
  expect(Consumer).toBeTypeOf("function");
});
