import type { DeepKeys, DeepValue } from "@tanstack/react-form";

import type { TenonSliderOptions } from "#/components/tenon/tenon-slider/types/tenon-slider.types.ts";

type IsAny<Value> = 0 extends 1 & Value ? true : false;
type AcceptsExactly<Value, Writable> =
  IsAny<Value> extends true
    ? false
    : [Value] extends [Writable]
      ? [Writable] extends [Value]
        ? true
        : false
      : false;

export type SliderSingleFieldName<Model> = {
  [Name in DeepKeys<Model>]: AcceptsExactly<DeepValue<Model, Name>, number> extends true
    ? Name
    : never;
}[DeepKeys<Model>];

// A complete mutable tuple write is also assignable to an exact readonly tuple model.
export type SliderRangeFieldName<Model> = {
  [Name in DeepKeys<Model>]: IsAny<DeepValue<Model, Name>> extends true
    ? never
    : [DeepValue<Model, Name>] extends [readonly [number, number]]
      ? [[number, number]] extends [DeepValue<Model, Name>]
        ? Name
        : never
      : never;
}[DeepKeys<Model>];

export type SliderFieldName<Model> = SliderSingleFieldName<Model> | SliderRangeFieldName<Model>;

type RemovedSliderProp = "mode" | "scale" | "stops" | "options" | "allowClear" | "orientation";

export type TenonFormSliderProps<Model, Name extends DeepKeys<Model>> = TenonSliderOptions & {
  [Key in RemovedSliderProp]?: never;
} & {
  onValueCommitted?: (value: DeepValue<Model, Name>) => void;
} & ([Name] extends [SliderSingleFieldName<Model>]
    ? { range?: false; thumbLabels?: never }
    : [Name] extends [SliderRangeFieldName<Model>]
      ? { range: true; thumbLabels?: readonly [string, string] }
      : { range: never; thumbLabels?: never });
