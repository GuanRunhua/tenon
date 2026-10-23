// Compile-only consumers exercise the production member inference and intentional negative controls.
import { useForm } from "@tanstack/react-form";
import type { DeepValue } from "@tanstack/react-form";
import { expect, it } from "vite-plus/test";
import { z } from "zod";

import { useTenonFormFields } from "./use-tenon-form-fields.tsx";

class ExtendedDate extends Date {
  extra = "must survive";
}
type BrandedDate = Date & { readonly brand: "date" };
type BrandedString = string & { readonly brand: "day" };
type Model = {
  date: Date;
  nullable: Date | null;
  optional?: Date | null;
  optionalNoNull?: Date;
  text: string;
  nullableText: string | null;
  optionalText?: string | null;
  range: { from: Date | null; to: Date | null };
  absentRange?: { from: Date | null; to: Date | null } | null;
  stringRange: { from: string | null; to: string | null };
  mixed: { from: Date | null; to: string | null };
  optionalEnd: { from: Date | null; to?: Date | null };
  nonNullableEnd: { from: Date; to: Date };
  extraRange: { from: Date | null; to: Date | null; extra: string };
  optionalExtraRange: { from: Date | null; to: Date | null; extra?: string };
  brandedRange: { from: BrandedDate | null; to: BrandedDate | null };
  literalRange: { from: "2026-01-01" | null; to: "2026-01-01" | null };
  unionRange: { from: Date | null; to: Date | null } | { from: string | null; to: string | null };
  subclass: ExtendedDate;
  brandedDate: BrandedDate;
  brandedString: BrandedString;
  literal: "2026-01-01";
  mixedScalar: Date | string;
  nullOnly: null;
  nested: { date?: Date | null };
  other: number;
};
declare const defaults: Model;
declare function chooseName<Value extends string>(first: Value, second: Value): Value;
declare function assertAssignable<Value>(value: Value): void;
declare const dynamicShowTime: boolean;
export function NamedConsumer() {
  const form = useForm({
    defaultValues: defaults,
    onSubmit: ({ value }) => assertAssignable<Model>(value),
  });
  const {
    TenonFormDatePicker: Single,
    TenonFormDateRangePicker: Range,
    TenonFormItem,
  } = useTenonFormFields(form);
  <Single label="Date" name="date" />;
  <Single
    label="Date and time"
    name="date"
    showTime
    precision="second"
    openOnFocus={false}
    defaultOpen
  />;
  <Range
    label="Date-time range"
    name="range"
    showTime
    open={false}
    onOpenChange={(open) => assertAssignable<boolean>(open)}
  />;
  <Single label="Local date-time" name="nullableText" valueType="string" showTime allowClear />;
  // @ts-expect-error separate DateTime members do not exist
  void useTenonFormFields(form).TenonFormDateTimePicker;
  // @ts-expect-error separate DateTimeRange members do not exist
  void useTenonFormFields(form).TenonFormDateTimeRangePicker;
  <Single label="Date" name="date" valueType="date" allowClear={false} />;
  <Single label="Date" name="nullable" allowClear />;
  <Single label="Date" name="optional" allowClear />;
  <Single label="Date" name="optionalNoNull" />;
  <Single label="Date" name="nested.date" allowClear />;
  <Single label="Date" name="text" valueType="string" />;
  <Single label="Date" name="nullableText" valueType="string" allowClear />;
  <Single label="Date" name="optionalText" valueType="string" allowClear />;
  <Range label="Range" name="range" allowClear />;
  <Range label="Range" name="absentRange" allowClear />;
  <Range label="Range" name="stringRange" valueType="string" allowClear />;
  <Range label="Open range" name="range" allowOpenRange />;
  <Range label="Open local range" name="stringRange" valueType="string" allowOpenRange />;
  <Range label="Dynamic date/time range" name="range" showTime={dynamicShowTime} />;
  // @ts-expect-error scalar dates do not have range completeness
  <Single label="Date" name="date" allowOpenRange />;
  // @ts-expect-error open bounds are date-only; date-time Confirm remains complete
  <Range label="Date-time range" name="range" showTime allowOpenRange />;
  // @ts-expect-error an open date-only range cannot enable time dynamically
  <Range label="Dynamic range" name="range" showTime={dynamicShowTime} allowOpenRange />;
  <Single
    label="Date"
    name="nullable"
    validators={{
      onChange: ({ value, fieldApi }) => {
        assertAssignable<Date | null>(value);
        assertAssignable<Model>(fieldApi.form.state.values);
        // @ts-expect-error contextual callback values must not degrade to any
        const wrong: number = value;
        // @ts-expect-error full native form model remains typed
        const wrongModel: boolean = fieldApi.form.state.values.other;
        void wrong;
        void wrongModel;
        return value === null ? "required" : undefined;
      },
      onBlur: z.date().nullable(),
      onSubmitAsync: async ({ value, signal, fieldApi }) => {
        assertAssignable<Date | null>(value);
        assertAssignable<AbortSignal>(signal);
        assertAssignable<Model>(fieldApi.form.state.values);
        return undefined;
      },
      onChangeListenTo: ["other"],
    }}
    listeners={{
      onChange: ({ value, fieldApi }) => {
        assertAssignable<Date | null>(value);
        assertAssignable<Model>(fieldApi.form.state.values);
      },
    }}
    asyncAlways
    asyncDebounceMs={50}
  />;
  <Range
    label="Range"
    name="absentRange"
    validators={{
      onSubmit: ({ value }) => {
        assertAssignable<Model["absentRange"]>(value);
        return undefined;
      },
    }}
    renderReadOnly={({ value, name }) => {
      assertAssignable<Model["absentRange"]>(value);
      assertAssignable<"absentRange">(name);
      return null;
    }}
  />;
  <TenonFormItem label="Native" name="date">
    {({ field }) => {
      assertAssignable<Date>(field.state.value);
      return null;
    }}
  </TenonFormItem>;
  const inputSlot = { placeholder: "Date", className: "probe", maxLength: 12 };
  <Single
    label="Date"
    name="date"
    slotProps={{ control: inputSlot, calendar: { showWeekNumber: true } }}
  />;
  <Range label="Range" name="range" slotProps={{ fromInput: inputSlot, toInput: inputSlot }} />;
  // @ts-expect-error string model requires explicit string mode
  <Single label="Date" name="text" />;
  // @ts-expect-error Date model does not accept string mode
  <Single label="Date" name="date" valueType="string" />;
  // @ts-expect-error string model does not accept Date mode
  <Single label="Date" name="text" valueType="date" />;
  // @ts-expect-error clearing must write null into the selected model
  <Single label="Date" name="date" allowClear />;
  // @ts-expect-error string non-nullable model cannot clear
  <Single label="Date" name="text" valueType="string" allowClear />;
  // @ts-expect-error unrelated value kind
  <Single label="Date" name="other" />;
  // @ts-expect-error Date/string scalar union is not a writable single kind
  <Single label="Date" name="mixedScalar" />;
  // @ts-expect-error null-only has no kind
  <Single label="Date" name="nullOnly" />;
  // @ts-expect-error additional subclass fields cannot be recreated by native Date writes
  <Single label="Date" name="subclass" />;
  // @ts-expect-error Date brand cannot be recreated
  <Single label="Date" name="brandedDate" />;
  // @ts-expect-error string brand cannot be recreated
  <Single label="Date" name="brandedString" valueType="string" />;
  // @ts-expect-error arbitrary canonical strings cannot be written to one literal
  <Single label="Date" name="literal" valueType="string" />;
  // @ts-expect-error mixed range kinds are rejected
  <Range label="Range" name="mixed" />;
  // @ts-expect-error endpoints must be present nullable leaves
  <Range label="Range" name="optionalEnd" />;
  // @ts-expect-error calendar publishes a partial nullable endpoint
  <Range label="Range" name="nonNullableEnd" />;
  // @ts-expect-error required extra fields would be discarded by a range write
  <Range label="Range" name="extraRange" />;
  // @ts-expect-error range contract owns only from/to, preserving no extra metadata
  <Range label="Range" name="optionalExtraRange" />;
  // @ts-expect-error range Date brands cannot be recreated
  <Range label="Range" name="brandedRange" />;
  // @ts-expect-error range literal strings cannot be arbitrary writes
  <Range label="Range" name="literalRange" valueType="string" />;
  // @ts-expect-error root range union mixes modes
  <Range label="Range" name="unionRange" />;
  // @ts-expect-error range name/mode correlation
  <Range label="Range" name="stringRange" />;
  // @ts-expect-error range Date name/mode correlation
  <Range label="Range" name="range" valueType="string" />;
  // @ts-expect-error scalar name is not a range
  <Range label="Range" name="date" />;
  const wrongInput = { value: "owned", className: "probe" };
  // @ts-expect-error owned key must fail through predeclared objects
  <Single label="Date" name="date" slotProps={{ control: wrongInput }} />;
  const wrongEvent = { onChange: () => undefined };
  // @ts-expect-error value-channel event is owned
  <Range label="Range" name="range" slotProps={{ fromInput: wrongEvent }} />;
  const wrongCalendar = { numberOfMonths: 3, className: "probe" };
  // @ts-expect-error responsive month count is owned even predeclared
  <Range label="Range" name="range" slotProps={{ calendar: wrongCalendar }} />;
  const wrongSelected = { selected: new Date() };
  // @ts-expect-error selection value is owned even predeclared
  <Single label="Date" name="date" slotProps={{ calendar: wrongSelected }} />;
  const wrongZone = { timeZone: "UTC" };
  // @ts-expect-error zone inheritance is owned
  <Single label="Date" name="date" slotProps={{ calendar: wrongZone }} />;
  // @ts-expect-error single uses control, not fromInput
  <Single label="Date" name="date" slotProps={{ fromInput: {} }} />;
  // @ts-expect-error range uses fromInput/toInput, not control
  <Range label="Range" name="range" slotProps={{ control: {} }} />;
  const nullableName: "date" | "nullable" = chooseName("date", "nullable");
  <Single label="Date" name={nullableName} />;
  // @ts-expect-error every possible name must accept null, not only one union member
  <Single label="Date" name={nullableName} allowClear />;
  // @ts-expect-error undefined absence does not permit writing null
  <Single label="Date" name="optionalNoNull" allowClear />;
  const unionName: "date" | "text" = chooseName("date", "text");
  // @ts-expect-error a union cannot hide a mode mismatch
  <Single label="Date" name={unionName} />;
  return null;
}

export function InlineConsumer() {
  const form = useForm({
    defaultValues: { when: new Date(), text: "", range: { from: new Date(), to: null } },
    validators: { onSubmit: ({ value }) => (value.text ? undefined : "required") },
  });
  const { TenonFormDatePicker: Single } = useTenonFormFields(form);
  <Single
    label="Date"
    name="when"
    validators={{
      onChange: ({ value, fieldApi }) => {
        assertAssignable<Date>(value);
        assertAssignable<string>(fieldApi.form.state.values.text);
        // @ts-expect-error anonymous model callback inference remains Date
        const wrong: string = value;
        void wrong;
        return undefined;
      },
    }}
  />;
  <Single label="Date" name="text" valueType="string" />;
  // @ts-expect-error no nullable endpoints inferred from new Date defaults: complete draft T is caller-owned
  useTenonFormFields(form).TenonFormDateRangePicker({ label: "Range", name: "range" });
  return null;
}
const modelSchema = z.object({
  when: z.date().nullable(),
  text: z.string(),
  range: z.object({ from: z.string().nullable(), to: z.string().nullable() }),
  localOnly: z.boolean(),
});
type SchemaModel = z.infer<typeof modelSchema>;
const schemaDefaults: SchemaModel = {
  when: null,
  text: "",
  range: { from: null, to: null },
  localOnly: false,
};
export function SchemaConsumer() {
  const form = useForm({ defaultValues: schemaDefaults, validators: { onSubmit: modelSchema } });
  const { TenonFormDatePicker: Single, TenonFormDateRangePicker: Range } = useTenonFormFields(form);
  <Single
    label="Date"
    name="when"
    allowClear
    validators={{
      onChange: ({ value, fieldApi }) => {
        assertAssignable<Date | null>(value);
        assertAssignable<boolean>(fieldApi.form.state.values.localOnly);
        return undefined;
      },
    }}
  />;
  <Range label="Range" name="range" valueType="string" />;
  // @ts-expect-error output validation does not change field kind or implicit Date mode
  <Single label="Date" name="text" />;
  return null;
}
// A counterfactual proving the model lookup is not flattened to unknown.
type NativeNested = DeepValue<Model, "nested.date">;
export function NativeNestedConsumer(nativeNested: NativeNested) {
  assertAssignable<Date | null | undefined>(nativeNested);
  // @ts-expect-error nullability is retained
  assertAssignable<Date>(nativeNested);
}

it("keeps production consumer type cases available to the workspace compiler", () => {
  expect(NamedConsumer).toBeTypeOf("function");
});
