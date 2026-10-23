import type { DeepKeys, DeepValue } from "@tanstack/react-form";
import type { ComponentProps } from "react";

import type { Calendar } from "#/components/ui/calendar.tsx";
import type { Input } from "#/components/ui/input.tsx";

import type { TemporalPickerProps, TimePrecision } from "./tenon-form-time.types.ts";

export type TenonDateConfig = { format?: string; timeZone?: string };
export type TenonDateRange<Value> = { from: Value | null; to: Value | null };
type WritableName<Model, Write> = {
  [Name in DeepKeys<Model>]: [NonNullable<DeepValue<Model, Name>>] extends [never]
    ? never
    : [NonNullable<DeepValue<Model, Name>>] extends [Write]
      ? [Write] extends [NonNullable<DeepValue<Model, Name>>]
        ? Name
        : never
      : never;
}[DeepKeys<Model>];
type WritableRangeName<Model, Write> = {
  [Name in WritableName<Model, Write>]: Exclude<
    keyof NonNullable<DeepValue<Model, Name>>,
    "from" | "to"
  > extends never
    ? Name
    : never;
}[WritableName<Model, Write>];
export type DateFieldName<
  Model,
  IsRange extends boolean,
  Kind extends "date" | "string",
> = IsRange extends true
  ? WritableRangeName<Model, TenonDateRange<Kind extends "date" ? Date : string>>
  : WritableName<Model, Kind extends "date" ? Date : string>;
type NullableName<Model> = {
  [Name in DeepKeys<Model>]: null extends DeepValue<Model, Name> ? Name : never;
}[DeepKeys<Model>];
export type DateMode<Model, Name extends DeepKeys<Model>, IsRange extends boolean> = (
  | ({ valueType?: "date" } & ([Name] extends [DateFieldName<Model, IsRange, "date">]
      ? unknown
      : { valueType: never }))
  | ({ valueType: "string" } & ([Name] extends [DateFieldName<Model, IsRange, "string">]
      ? unknown
      : { valueType: never }))
) & {
  allowClear?: IsRange extends true
    ? boolean
    : [Name] extends [NullableName<Model>]
      ? boolean
      : false;
};
type OwnedInput =
  | "id"
  | "name"
  | "value"
  | "defaultValue"
  | "onChange"
  | "onInput"
  | "onBlur"
  | "onFocus"
  | "onKeyDown"
  | "disabled"
  | "readOnly"
  | "required"
  | "type"
  | "aria-invalid"
  | "aria-describedby"
  | "aria-labelledby"
  | "aria-required";
export type DateInputSlot = Omit<ComponentProps<typeof Input>, OwnedInput> & {
  [Key in OwnedInput]?: never;
};
type OwnedCalendar =
  | "mode"
  | "selected"
  | "defaultSelected"
  | "onSelect"
  | "timeZone"
  | "locale"
  | "disabled"
  | "hidden"
  | "startMonth"
  | "endMonth"
  | "numberOfMonths"
  | "month"
  | "defaultMonth"
  | "onMonthChange"
  | "pagedNavigation"
  | "reverseMonths"
  | "onDayClick"
  | "onDayKeyDown"
  | "required"
  | "min"
  | "max"
  | "excludeDisabled"
  | "today"
  | "autoFocus"
  | "dateLib"
  | "components"
  | "onKeyDown";
export type DateCalendarSlot = Omit<ComponentProps<typeof Calendar>, OwnedCalendar> & {
  [Key in OwnedCalendar]?: never;
};
export type TenonFormDateProps<IsRange extends boolean> = TenonDateConfig &
  TemporalPickerProps & {
    precision?: TimePrecision;
    minDate?: Date | string | null;
    maxDate?: Date | string | null;
    placeholder?: string;
    autoFocus?: boolean;
    slotProps?: { calendar?: DateCalendarSlot } & (IsRange extends true
      ? { fromInput?: DateInputSlot; toInput?: DateInputSlot; control?: never }
      : { control?: DateInputSlot; fromInput?: never; toInput?: never });
  } & (
    | { showTime?: boolean; allowOpenRange?: never }
    // Open bounds retain date-only filtering semantics; date-time Confirm stays complete.
    | { showTime?: false; allowOpenRange?: IsRange extends true ? boolean : never }
  );
