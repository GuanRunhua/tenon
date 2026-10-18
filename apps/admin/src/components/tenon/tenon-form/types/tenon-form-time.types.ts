import type { DeepKeys, DeepValue } from "@tanstack/react-form";

import type { DateFieldName, DateInputSlot } from "./tenon-form-date.types.ts";

export type TimePrecision = "minute" | "second";
export type TimeUnit = "hour" | "minute" | "second";
export type TemporalPickerProps = {
  openOnFocus?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
};
export type TimeFieldName<Model> = DateFieldName<Model, false, "string">;
type NullableName<Model> = {
  [Name in DeepKeys<Model>]: null extends DeepValue<Model, Name> ? Name : never;
}[DeepKeys<Model>];
export type TimeClearMode<Model, Name extends DeepKeys<Model>> = {
  allowClear?: [Name] extends [NullableName<Model>] ? boolean : false;
};
export type TenonFormTimePickerProps = TemporalPickerProps & {
  precision?: TimePrecision;
  min?: string | null;
  max?: string | null;
  placeholder?: string;
  autoFocus?: boolean;
  slotProps?: { control?: DateInputSlot };
};
