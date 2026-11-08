import { useForm } from "@tanstack/react-form";
import { expect, it } from "vite-plus/test";
import { z } from "zod";

import type { TenonFormCascaderOption } from "../types/tenon-form-cascader.types.ts";
import { useTenonFormFields } from "./use-tenon-form-fields.tsx";
type Leaf = "a" | "b";
type Model = {
  single: Leaf | null;
  nonnull: Leaf;
  optional?: Leaf;
  nested: { ids: readonly Leaf[] | null };
  ids: Leaf[];
  tuple: [Leaf, Leaf];
  incompatible: string[] | number[];
  object: { id: string };
  nullOnly: null;
  other: ("a" | "c")[];
  otherScalar: "b" | "c";
  truth: true | null;
};
const defaults: Model = {
  single: null,
  nonnull: "a",
  nested: { ids: null },
  ids: [],
  tuple: ["a", "b"],
  incompatible: [],
  object: { id: "a" },
  nullOnly: null,
  other: [],
  otherScalar: "b",
  truth: null,
};
const namedTree = [
  {
    value: "branch",
    label: <b>Branch</b>,
    textValue: "Branch",
    children: [
      { value: "a", label: "A" },
      { value: "b", label: "B", children: [] },
    ],
  },
] as const;
const apiChildren: { value: Leaf; label: string; children?: { value: Leaf; label: string }[] }[] = [
  { value: "a", label: "A" },
];
const safeApiTree = [
  { value: "b", label: "API parent or leaf", children: apiChildren },
] satisfies TenonFormCascaderOption<Leaf>[];
const unsafeApiTree = [{ value: "outside", label: "Possibly empty", children: apiChildren }];
const provenNonemptyApiTree: readonly [
  {
    value: "parent";
    label: string;
    children: readonly [TenonFormCascaderOption<Leaf>, ...TenonFormCascaderOption<Leaf>[]];
  },
] = [{ value: "parent", label: "Parent", children: [{ value: "a", label: "A" }] }];

const schema = z.object({
  choice: z.enum(["a", "b"]).nullable(),
  ids: z.array(z.enum(["a", "b"])),
});
const schemaDefaults: z.infer<typeof schema> = { choice: null, ids: [] };
export function Consumer({
  name,
  mixedName,
  mixedModeName,
  scalarName,
}: {
  name: "ids" | "other";
  mixedName: "single" | "nonnull";
  mixedModeName: "single" | "ids";
  scalarName: "nonnull" | "otherScalar";
}) {
  const form = useForm({ defaultValues: defaults });
  const inline = useForm({
    defaultValues: { n: 0, b: false, s: "", nested: { ids: [0, false, ""] } },
  });
  const derived = useForm({ defaultValues: schemaDefaults, validators: { onSubmit: schema } });
  const { TenonFormCascader: C, TenonFormSelect } = useTenonFormFields(form);
  const { TenonFormCascader: I } = useTenonFormFields(inline);
  const { TenonFormCascader: S } = useTenonFormFields(derived);
  return (
    <>
      <C
        name="single"
        label="Single"
        allowClear
        options={namedTree}
        validators={{
          onSubmit: ({ value, fieldApi }) => {
            const v: Leaf | null = value;
            const same: typeof v = fieldApi.state.value;
            return same === v ? undefined : "bad";
          },
        }}
        listeners={{
          onChange: ({ value }) => {
            const v: Leaf | null = value;
            void v;
          },
        }}
        renderReadOnly={({ value, name }) => {
          const v: Leaf | null = value;
          const n: "single" = name;
          return `${n}:${v}`;
        }}
      />
      <C
        name="nested.ids"
        label="Readonly array"
        multiple
        allowClear
        options={namedTree}
        minSelected={1}
        maxSelected={2}
        maxTagCount={0}
      />

      <C name="ids" label="Safe API" multiple options={safeApiTree} />
      <C name="ids" label="Nonempty API" multiple options={provenNonemptyApiTree} />
      <C
        name={name}
        label="Dynamic compatible array"
        multiple
        options={[{ value: "a", label: "A" }]}
      />
      <C name="optional" label="Optional" options={[{ value: "a", label: "A" }]} />
      <I
        name="n"
        label="Zero"
        options={[{ value: "parent", label: "Group", children: [{ value: 0, label: "Zero" }] }]}
      />
      <I
        name="nested.ids"
        label="Mixed"
        multiple
        options={[
          { value: 0, label: "Zero" },
          { value: false, label: "False" },
          { value: "", label: "Empty", children: [] },
        ]}
      />
      <S name="choice" label="Schema" options={namedTree} allowClear />
      <S
        name="ids"
        label="Schema array"
        options={namedTree}
        multiple
        listeners={{
          onChange: ({ value }) => {
            const v: Leaf[] = value;
            void v;
          },
        }}
      />
      <C
        name={scalarName}
        label="Safe scalar intersection"
        options={[{ value: "b", label: "B" }]}
      />
      <C name="truth" label="Literal true" allowClear options={[{ value: true, label: "Yes" }]} />
      <C
        name="single"
        label="Rich no-search"
        showSearch={false}
        options={[{ value: "a", label: <b>A</b>, textValue: "A" }]}
      />
      {/* @ts-expect-error mixed scalar/array dynamic name cannot choose scalar mode */}
      <C name={mixedModeName} label="Mixed scalar mode" options={[]} />
      {/* @ts-expect-error mixed scalar/array dynamic name cannot choose array mode */}
      <C name={mixedModeName} label="Mixed array mode" multiple options={[]} />
      {/* @ts-expect-error dynamic scalars accept only the intersection of their exact leaves */}
      <C name={scalarName} label="Unsafe scalar leaf" options={[{ value: "a", label: "A" }]} />
      {/* @ts-expect-error true-only scalar cannot accept false */}
      <C name="truth" label="Bad truth" options={[{ value: false, label: "No" }]} />
      <C
        name="single"
        label="No-search text"
        showSearch={false}
        // @ts-expect-error rich label text is required even with search disabled
        options={[{ value: "a", label: <b>A</b> }]}
      />
      {/* @ts-expect-error possibly empty heterogeneous parent could become invalid leaf */}
      <C name="ids" label="Unsafe API" multiple options={unsafeApiTree} />
      <C
        name="ids"
        label="Empty parent"
        multiple
        // @ts-expect-error explicit empty children is a leaf outside the model
        options={[{ value: "parent", label: "Bad", children: [] }]}
      />
      {/* @ts-expect-error missing children makes outside-model value a leaf */}
      <C name="single" label="Bad leaf" options={[{ value: "parent", label: "Bad" }]} />
      <C
        name="single"
        label="Bad nested"
        options={[
          // @ts-expect-error invalid nested leaf
          { value: "parent", label: "Branch", children: [{ value: "outside", label: "Bad" }] },
        ]}
      />
      {/* @ts-expect-error readonly tuples cannot accept arbitrary complete edits */}
      <C name="tuple" label="Tuple" multiple options={[]} />
      {/* @ts-expect-error different array union is not safely writable */}
      <C name="incompatible" label="Array union" multiple options={[]} />
      {/* @ts-expect-error array requires multiple */}
      <C name="ids" label="Wrong mode" options={[]} />
      {/* @ts-expect-error scalar cannot use multiple */}
      <C name="single" label="Wrong mode" multiple options={[]} />
      {/* @ts-expect-error nonnullable scalar cannot clear */}
      <C name="nonnull" label="Clear" allowClear options={[]} />
      {/* @ts-expect-error undefined-only absence cannot clear to null */}
      <C name="optional" label="Clear" allowClear options={[]} />
      {/* @ts-expect-error every dynamic name must be nullable */}
      <C name={mixedName} label="Dynamic clear" allowClear options={[]} />
      {/* @ts-expect-error dynamic array names require common writable leaf */}
      <C name={name} label="Dynamic leaf" multiple options={[{ value: "b", label: "B" }]} />
      {/* @ts-expect-error scalar count is unavailable */}
      <C name="single" label="Count" minSelected={1} options={[]} />
      {/* @ts-expect-error React label needs textValue */}
      <C name="single" label="Rich" options={[{ value: "a", label: <b>A</b> }]} />
      {/* @ts-expect-error absence-only field cannot bind */}
      <C name="nullOnly" label="Null" options={[]} />
      {/* @ts-expect-error object cannot bind */}
      <C name="object" label="Object" options={[]} />
      {/* @ts-expect-error unknown path */}
      <C name="missing" label="Missing" options={[]} />
      <C
        name="ids"
        label="Callback"
        multiple
        options={[]}
        validators={{
          onSubmit: ({ value }) => {
            // @ts-expect-error exact callback model
            const wrong: number = value;
            return String(wrong);
          },
        }}
      />
      <TenonFormSelect name="single" label="Sibling" options={[{ value: "a", label: "A" }]} />
    </>
  );
}

it("retains exact full-model Cascader source consumers", () =>
  expect(Consumer).toBeTypeOf("function"));
