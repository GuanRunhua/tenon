// Compile-only fixtures use the actual public bound Slider member.
import { useForm } from "@tanstack/react-form";
import { expect, it } from "vite-plus/test";
import { z } from "zod";

import type {
  SliderSingleFieldName,
  SliderRangeFieldName,
} from "../types/tenon-form-slider.types.ts";
import { useTenonFormFields } from "./use-tenon-form-fields.tsx";

declare function expectType<Value>(value: Value): void;
type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends <Value>() => Value extends Right ? 1 : 2
    ? true
    : false;
type Model = {
  amount: number;
  backup: number;
  range: [number, number];
  otherRange: [number, number];
  readonlyRange: readonly [number, number];
  nested: { amount: number; range: [number, number] };
  nullable: number | null;
  undefinedValue: number | undefined;
  optional?: number;
  nullableRange: [number, number] | null;
  undefinedRange: [number, number] | undefined;
  optionalRange?: [number, number];
  array: number[];
  readonlyArray: readonly number[];
  short: [number];
  long: [number, number, number];
  optionalEnd: [number, number?];
  variadic: [number, ...number[]];
  mixed: [number, string];
  literal: 1 | 2;
  literalRange: [0, 100];
  branded: number & { readonly brand: unique symbol };
  text: string;
  boolean: boolean;
  object: { value: number };
  unknown: unknown;
  impossible: never;
};
declare const DEFAULTS: Model;
declare const scalarName: "amount" | "backup";
declare const rangeName: "range" | "otherRange";

// A typed model is supplied once, at native initialization, rather than on the member.
export function SourceConsumer() {
  const form = useForm({
    defaultValues: DEFAULTS,
    validators: {
      onChange: ({ value }) => {
        expectType<Model>(value);
        return undefined;
      },
    },
    onSubmit: ({ value }) => {
      expectType<number>(value.amount);
      expectType<[number, number]>(value.range);
    },
  });
  const { TenonFormSlider: Slider, TenonFormItem } = useTenonFormFields(form);
  expectType<SliderSingleFieldName<Model>>("amount");
  expectType<SliderRangeFieldName<Model>>("range");
  <Slider name="amount" label="Amount" />;
  <Slider name="nested.amount" label="Nested" min={0} max={1} step={0.1} />;
  <Slider name={scalarName} label="Dynamic numeric" range={false} />;
  <Slider name="range" label="Range" range />;
  <Slider name="readonlyRange" label="Readonly tuple model" range />;
  <Slider name="nested.range" label="Nested range" range />;
  <Slider name={rangeName} label="Dynamic range" range />;
  <Slider
    name="amount"
    label="Presentation"
    readOnly
    disabled
    hidden
    helperText="Helper"
    description="Description"
    marks={[{ value: 0 }, { value: 50, label: "Half" }]}
    formatValue={(value) => {
      expectType<true>(true satisfies Equal<typeof value, number>);
      return `${value}%`;
    }}
    renderReadOnly={({ value, name }) => {
      expectType<number>(value);
      expectType<"amount">(name);
      return value;
    }}
  />;
  <Slider
    name="amount"
    label="Callbacks"
    onValueCommitted={(value) => {
      expectType<number>(value);
    }}
    asyncAlways
    asyncDebounceMs={25}
    validators={{
      onMount: ({ value, fieldApi }) => {
        expectType<number>(value);
        expectType<Model>(fieldApi.form.state.values);
        return undefined;
      },
      onChange: ({ value, fieldApi }) => {
        expectType<number>(value);
        expectType<"amount">(fieldApi.name);
        return value > 0 ? undefined : "positive";
      },
      onChangeAsync: async ({ value, signal }) => {
        expectType<number>(value);
        expectType<AbortSignal>(signal);
        return undefined;
      },
      onBlur: ({ value }) => {
        expectType<number>(value);
        return undefined;
      },
      onBlurAsync: async ({ value, signal }) => {
        expectType<number>(value);
        expectType<AbortSignal>(signal);
        return undefined;
      },
      onSubmit: ({ value }) => {
        expectType<number>(value);
        return undefined;
      },
      onSubmitAsync: async ({ value, signal }) => {
        expectType<number>(value);
        expectType<AbortSignal>(signal);
        return undefined;
      },
      onDynamic: ({ value }) => {
        expectType<number>(value);
        return undefined;
      },
      onDynamicAsync: async ({ value, signal }) => {
        expectType<number>(value);
        expectType<AbortSignal>(signal);
        return undefined;
      },
      onChangeListenTo: ["backup", "nested.amount"],
    }}
    listeners={{
      onChange: ({ value, fieldApi }) => {
        expectType<number>(value);
        expectType<Model>(fieldApi.form.state.values);
      },
      onBlur: ({ value }) => {
        expectType<number>(value);
      },
      onMount: ({ value }) => {
        expectType<number>(value);
      },
      onSubmit: ({ value }) => {
        expectType<number>(value);
      },
    }}
  />;
  <Slider
    name="range"
    label="Tuple callbacks"
    range
    validators={{
      onChange: ({ value, fieldApi }) => {
        expectType<true>(true satisfies Equal<typeof value, [number, number]>);
        expectType<"range">(fieldApi.name);
        return value[0] <= value[1] ? undefined : "ordered";
      },
      onChangeAsync: async ({ value, signal }) => {
        expectType<[number, number]>(value);
        expectType<AbortSignal>(signal);
        return undefined;
      },
    }}
    listeners={{
      onChange: ({ value }) => {
        expectType<[number, number]>(value);
      },
    }}
    onValueCommitted={(value) => {
      expectType<true>(true satisfies Equal<typeof value, [number, number]>);
    }}
    renderReadOnly={({ value, name }) => {
      expectType<[number, number]>(value);
      expectType<"range">(name);
      return value.join("–");
    }}
  />;
  <Slider name="amount" label="Schema" validators={{ onChange: z.number().min(0) }} />;
  <Slider
    name="range"
    label="Tuple schema"
    range
    validators={{ onChange: z.tuple([z.number(), z.number()]) }}
  />;
  <TenonFormItem name="range" label="Real existing Item">
    {({ field }) => {
      expectType<[number, number]>(field.state.value);
      expectType<Model>(field.form.state.values);
      return null;
    }}
  </TenonFormItem>;
  return null;
}

// Inline/default/schema models must infer without explicit hook or member type arguments.
export function InlineConsumer() {
  const form = useForm({ defaultValues: { quantity: 12, nested: { ratio: 0.5 } } });
  const { TenonFormSlider: Slider } = useTenonFormFields(form);
  return (
    <Slider
      name="quantity"
      label="Inline"
      validators={{
        onChange: ({ value, fieldApi }) => {
          expectType<number>(value);
          expectType<number>(fieldApi.form.state.values.nested.ratio);
          return undefined;
        },
      }}
    />
  );
}
const modelSchema = z.object({ amount: z.number(), range: z.tuple([z.number(), z.number()]) });
const schemaDefaults: z.infer<typeof modelSchema> = { amount: 10, range: [20, 40] };
export function SchemaConsumer() {
  const form = useForm({ defaultValues: schemaDefaults, validators: { onChange: modelSchema } });
  const { TenonFormSlider: Slider } = useTenonFormFields(form);
  return (
    <Slider
      name="range"
      label="Schema model"
      range
      onValueCommitted={(value) => {
        expectType<[number, number]>(value);
      }}
    />
  );
}

it("retains actual public Slider consumer inference", () =>
  expect(SourceConsumer).toBeTypeOf("function"));
