// Compiler fixtures exercise the public bound surface; these components are never mounted.
import { useForm } from "@tanstack/react-form";
import { expectTypeOf, it } from "vite-plus/test";
import { z } from "zod";

import type { TagFieldName } from "../types/tenon-form-tag.types.ts";
import { useTenonFormFields } from "./use-tenon-form-fields.tsx";

declare const BRAND: unique symbol;
type Brand = string & { readonly [BRAND]: "validated" };
type BrandedArray = string[] & { readonly [BRAND]: "collection" };
type EnumValue = "React" | "Vue";
type Model = {
  tags: string[];
  nullable: string[] | null;
  optional?: string[];
  absent: string[] | undefined;
  both: string[] | null | undefined;
  readonlyTags: readonly string[];
  readonly nullableReadonly?: readonly string[] | null;
  nested: { tags: string[] };
  maybeNested?: { tags: string[] } | null;
  rows: { tags: string[]; count: number }[];
  title: string;
  active: boolean;
  count: number | null;
  literal: EnumValue[];
  branded: Brand[];
  brandedArray: BrandedArray;
  tuple: [string, string];
  readonlyTuple: readonly [string, string];
  optionalTuple: [string?];
  requiredRestTuple: [string, ...string[]];
  scalar: string;
  numbers: number[];
  objects: { label: string }[];
  mixed: (string | number)[];
  nullableElements: (string | null)[];
  readonlyLiteral: readonly EnumValue[];
  unknown: unknown;
  unknownArray: unknown[];
  opaque: ReturnType<typeof JSON.parse>;
  opaqueArray: ReturnType<typeof JSON.parse>[];
  neverArray: never[];
  nullOnly: null;
  undefinedOnly: undefined;
  never: never;
  wrongUnion: string[] | number[];
  mixedContainer: string[] | string;
  boxed: InstanceType<typeof String>[];
};
declare const defaults: Model;
declare function check<Value>(value: Value): void;
type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends <Value>() => Value extends Right ? 1 : 2
    ? true
    : false;
type Expect<Condition extends true> = Condition;

// Exact name eligibility guards against any/unknown leakage hidden by assignability assertions.
type ExpectedNames =
  | "tags"
  | "nullable"
  | "optional"
  | "absent"
  | "both"
  | "readonlyTags"
  | "nullableReadonly"
  | "nested.tags"
  | "maybeNested.tags"
  | `rows[${number}].tags`;
export type ExactNames = Expect<Equal<TagFieldName<Model>, ExpectedNames>>;
export type UnknownModelHasNoNames = Expect<Equal<TagFieldName<unknown>, never>>;
export type OpaqueModelHasNoNames = Expect<
  Equal<TagFieldName<ReturnType<typeof JSON.parse>>, never>
>;

export function NamedConsumer() {
  const form = useForm({ defaultValues: defaults, onSubmit: ({ value }) => check<Model>(value) });
  const {
    TenonFormTagInput: Tags,
    TenonFormItem: Item,
    TenonFormInput: Input,
    TenonFormNumberInput: NumberInput,
    TenonFormSelect: Select,
    TenonFormDependency: Dependency,
  } = useTenonFormFields(form);
  <Tags name="tags" label="Tags" />;
  <Tags
    name="nullable"
    label="Nullable"
    renderReadOnly={({ value, name }) => {
      check<string[] | null>(value);
      check<"nullable">(name);
      // @ts-expect-error nullable value must retain null
      check<string[]>(value);
      // @ts-expect-error read-only value is not an unrelated scalar
      check<number>(value);
      return value?.join(", ");
    }}
  />;
  <Tags
    name="optional"
    label="Optional"
    validators={{
      onChange: ({ value }) => {
        check<string[] | undefined>(value);
        // @ts-expect-error optional field absence is retained
        check<string[]>(value);
        return undefined;
      },
    }}
  />;
  <Tags name="absent" label="Undefined" />;
  <Tags name="both" label="Both" />;
  <Tags
    name="readonlyTags"
    label="Readonly"
    validators={{
      onChange: ({ value }) => {
        check<readonly string[]>(value);
        // @ts-expect-error readonly declaration is retained in callbacks
        value.push("wrong");
        return undefined;
      },
    }}
  />;
  <Tags name="nullableReadonly" label="Readonly nullable" />;
  <Tags name="nested.tags" label="Nested" />;
  <Tags
    name="maybeNested.tags"
    label="Nullable ancestor"
    validators={{
      onChange: ({ value }) => {
        check<string[] | null | undefined>(value);
        // @ts-expect-error nullable ancestor is not erased
        check<string[]>(value);
        return undefined;
      },
    }}
  />;
  <Tags
    name="rows[2].tags"
    label="Indexed"
    validators={{
      onChange: ({ value, fieldApi }) => {
        check<string[]>(value);
        check<number>(fieldApi.form.state.values.rows[0]?.count ?? 0);
        // @ts-expect-error indexed leaf value is still an array
        check<string>(value);
        return undefined;
      },
    }}
  />;
  <Tags
    name="tags"
    label="API"
    allowClear
    placeholder="Enter"
    autoFocus
    allowSubmitWith={["duplicate", "empty_string"]}
    feedbackTone="warning"
  />;
  const allow: readonly ("duplicate" | "empty_string")[] = ["duplicate"];
  <Tags name="tags" label="Readonly policy" allowSubmitWith={allow} feedbackTone="none" />;
  <Tags name="tags" label="Strict" allowSubmitWith={[]} feedbackTone="error" />;
  <Tags
    name="tags"
    label="Info"
    feedbackTone="info"
    hidden
    disabled={false}
    readOnly={false}
    required
  />;
  <Tags
    name="tags"
    label="Native options"
    asyncAlways
    asyncDebounceMs={20}
    validators={{
      onChangeListenTo: ["title", "rows[0].count"],
      onChange: ({ value, fieldApi }) => {
        check<string[]>(value);
        check<boolean>(fieldApi.form.state.values.active);
        // @ts-expect-error native current value is not any
        check<number>(value);
        return value.length ? undefined : "required";
      },
      onChangeAsync: async ({ value, fieldApi, signal }) => {
        check<string[]>(value);
        check<AbortSignal>(signal);
        check<Model>(fieldApi.form.state.values);
        return undefined;
      },
      onBlur: ({ value }) => (value.length ? undefined : "blur"),
      onSubmit: ({ value }) => (value.length ? undefined : "submit"),
    }}
    listeners={{
      onChange: ({ value, fieldApi }) => {
        check<string[]>(value);
        check<string>(fieldApi.form.state.values.title);
        fieldApi.form.setFieldValue("tags", [...value, "new"]);
        // @ts-expect-error selected value element does not widen
        fieldApi.form.setFieldValue("tags", [1]);
      },
    }}
  />;
  // Native current-field writes accept fresh ordinary arrays even for declared readonly containers.
  <Item name="readonlyTags" label="Readonly native write">
    {({ field }) => {
      field.handleChange(["fresh"]);
      check<readonly string[]>(field.state.value);
      return null;
    }}
  </Item>;
  <Input name="title" label="Sibling" />;
  <NumberInput name="count" label="Count" preserveDraftOnBlur />;
  // @ts-expect-error the opt-in is a boolean production policy
  <NumberInput name="count" label="Count" preserveDraftOnBlur="yes" />;
  <Select
    name="literal"
    label="Finite select"
    multiple
    options={[{ value: "React", label: "React" }]}
  />;
  <Dependency names={["title", "tags"]}>
    {({ title, tags }) => {
      check<string>(title);
      check<string[]>(tags);
      // @ts-expect-error real sibling dependency inference remains precise
      check<number>(title);
      return null;
    }}
  </Dependency>;
  // @ts-expect-error nonexistent field names are rejected
  <Tags name="missing" label="Invalid" />;
  // @ts-expect-error literal element arrays cannot accept arbitrary strings
  <Tags name="literal" label="Invalid" />;
  // @ts-expect-error branded elements require validation
  <Tags name="branded" label="Invalid" />;
  // @ts-expect-error branded collections cannot receive an ordinary new array
  <Tags name="brandedArray" label="Invalid" />;
  // @ts-expect-error fixed tuples cannot support arbitrary add/remove
  <Tags name="tuple" label="Invalid" />;
  // @ts-expect-error readonly tuples still require a fixed length
  <Tags name="readonlyTuple" label="Invalid" />;
  // @ts-expect-error optional tuples cannot accept arbitrary length
  <Tags name="optionalTuple" label="Invalid" />;
  // @ts-expect-error required-prefix rest tuples cannot accept empty arrays
  <Tags name="requiredRestTuple" label="Invalid" />;
  // @ts-expect-error scalar string is not a string-array field
  <Tags name="scalar" label="Invalid" />;
  // @ts-expect-error number elements are not ordinary strings
  <Tags name="numbers" label="Invalid" />;
  // @ts-expect-error object elements are not strings
  <Tags name="objects" label="Invalid" />;
  // @ts-expect-error mixed elements are not guaranteed string values
  <Tags name="mixed" label="Invalid" />;
  // @ts-expect-error nullable elements cannot be rendered as ordinary strings
  <Tags name="nullableElements" label="Invalid" />;
  // @ts-expect-error readonly finite values still cannot accept arbitrary free text
  <Tags name="readonlyLiteral" label="Invalid" />;
  // @ts-expect-error unknown leaves cannot establish an array contract
  <Tags name="unknown" label="Invalid" />;
  // @ts-expect-error unknown elements cannot establish ordinary strings
  <Tags name="unknownArray" label="Invalid" />;
  // @ts-expect-error untyped leaves must not bypass the value gate
  <Tags name="opaque" label="Invalid" />;
  // @ts-expect-error untyped elements must not bypass the value gate
  <Tags name="opaqueArray" label="Invalid" />;
  // @ts-expect-error never elements cannot accept strings
  <Tags name="neverArray" label="Invalid" />;
  // @ts-expect-error no string-array value is declared
  <Tags name="nullOnly" label="Invalid" />;
  // @ts-expect-error no string-array value is declared
  <Tags name="undefinedOnly" label="Invalid" />;
  // @ts-expect-error never field cannot receive ordinary values
  <Tags name="never" label="Invalid" />;
  // @ts-expect-error a number-array possibility is outside the control contract
  <Tags name="wrongUnion" label="Invalid" />;
  // @ts-expect-error a scalar possibility is outside the control contract
  <Tags name="mixedContainer" label="Invalid" />;
  // @ts-expect-error boxed strings are not primitive text values
  <Tags name="boxed" label="Invalid" />;
  // @ts-expect-error arbitrary policy names are closed out
  <Tags name="tags" label="Invalid" allowSubmitWith={["schema_error"]} />;
  // @ts-expect-error policy is an array, not a boolean shortcut
  <Tags name="tags" label="Invalid" allowSubmitWith={true} />;
  // @ts-expect-error policy does not accept arbitrary string arrays
  <Tags name="tags" label="Invalid" allowSubmitWith={["duplicate", "blank"]} />;
  // @ts-expect-error tone values are a closed literal union
  <Tags name="tags" label="Invalid" feedbackTone="success" />;
  // @ts-expect-error caller cannot replace the bound value channel
  <Tags name="tags" label="Invalid" value={["new"]} />;
  // @ts-expect-error caller cannot use field default overrides
  <Tags name="tags" label="Invalid" defaultValue={["new"]} />;
  // @ts-expect-error caller cannot pass a foreign form instance
  <Tags name="tags" label="Invalid" form={form} />;
  // @ts-expect-error this text-array member owns its native field mode
  <Tags name="tags" label="Invalid" mode="array" />;
  // @ts-expect-error no offered-choice dropdown or source API
  <Tags name="tags" label="Invalid" options={[{ value: "x", label: "X" }]} />;
  // @ts-expect-error invalid native listener dependency names remain rejected
  <Tags name="tags" label="Invalid" validators={{ onChangeListenTo: ["missing"] }} />;
  <Tags
    name="tags"
    label="Invalid"
    validators={{
      // @ts-expect-error validator cannot substitute a number-array current value
      onChange: ({ value }: { value: number[] }) => (value.length ? undefined : "required"),
    }}
  />;
  <Tags
    name="tags"
    label="Invalid"
    renderReadOnly={({ name }) => {
      // @ts-expect-error read-only rendering name is selected precisely
      check<"nullable">(name);
      return null;
    }}
  />;
  return null;
}

// Anonymous inline default objects preserve native inferred relationships without repeated generics.
export function AnonymousConsumer() {
  const form = useForm({
    defaultValues: {
      tags: ["React"],
      nested: { tags: ["Vue"] },
      rows: [{ tags: ["Solid"], count: 1 }],
      title: "One",
      active: false,
    },
    validators: { onSubmit: ({ value }) => (value.tags.length ? undefined : "required") },
  });
  const {
    TenonFormTagInput: Tags,
    TenonFormItem: Item,
    TenonFormInput: Input,
    TenonFormDependency: Dependency,
  } = useTenonFormFields(form);
  <Tags
    name="tags"
    label="Inline"
    validators={{
      onChange: ({ value, fieldApi }) => {
        check<string[]>(value);
        check<boolean>(fieldApi.form.state.values.active);
        // @ts-expect-error inline current value retains string elements
        check<number[]>(value);
        return undefined;
      },
    }}
    renderReadOnly={({ value, name }) => {
      check<string[]>(value);
      check<"tags">(name);
      return value.join(", ");
    }}
  />;
  <Tags name="nested.tags" label="Nested inline" />;
  <Tags
    name="rows[0].tags"
    label="Indexed inline"
    listeners={{
      onChange: ({ value }) => {
        check<string[]>(value);
      },
    }}
  />;
  <Input name="title" label="Existing inline sibling" />;
  <Item name="tags" label="Actual Item">
    {({ field }) => {
      field.handleChange(["fresh"]);
      check<string[]>(field.state.value);
      return null;
    }}
  </Item>;
  <Dependency names={["tags", "title"]}>
    {({ tags, title }) => {
      check<string[]>(tags);
      check<string>(title);
      return null;
    }}
  </Dependency>;
  // @ts-expect-error anonymous paths do not widen to scalar sibling fields
  <Tags name="title" label="Invalid inline" />;
  return null;
}

const schema = z.object({
  tags: z.array(z.string()).nullable(),
  optional: z.array(z.string()).optional(),
  title: z.string(),
});
const schemaDefaults: z.infer<typeof schema> = { tags: null, title: "" };
export function SchemaConsumer() {
  const form = useForm({ defaultValues: schemaDefaults, validators: { onSubmit: schema } });
  const { TenonFormTagInput: Tags } = useTenonFormFields(form);
  <Tags name="tags" label="Schema" validators={{ onChange: z.array(z.string()).nullable() }} />;
  <Tags name="optional" label="Schema optional" />;
  return null;
}

const emptyTags: string[] = [];
export function TypedEmptyConsumer() {
  const form = useForm({ defaultValues: { tags: emptyTags } });
  const { TenonFormTagInput: Tags } = useTenonFormFields(form);
  <Tags name="tags" label="Typed empty" />;
  return null;
}

// A never[] inferred from bare empty defaults needs a caller-owned ordinary array annotation.
export function UnannotatedEmptyConsumer() {
  const form = useForm({ defaultValues: { tags: [] } });
  const { TenonFormTagInput: Tags } = useTenonFormFields(form);
  // @ts-expect-error no ordinary string element has been declared for a never[] default
  <Tags name="tags" label="Unannotated" />;
  return null;
}

it("retains the exact writable array name set", () => {
  expectTypeOf<TagFieldName<Model>>().toEqualTypeOf<ExpectedNames>();
});
