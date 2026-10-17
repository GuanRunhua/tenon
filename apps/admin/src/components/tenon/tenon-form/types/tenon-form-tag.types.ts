import type { DeepKeys, DeepValue } from "@tanstack/react-form";

// Free entry must accept an arbitrary fresh string array, excluding opaque leaves and elements.
type IsAny<Value> = 0 extends 1 & Value ? true : false;
type TagValue<Value> =
  IsAny<Value> extends true
    ? never
    : [NonNullable<Value>] extends [readonly (infer Item)[]]
      ? IsAny<Item> extends true
        ? never
        : [Item] extends [string]
          ? [string[]] extends [NonNullable<Value>]
            ? Value
            : never
          : never
      : never;
export type TagFieldName<Model> = {
  [Name in DeepKeys<Model>]: [TagValue<DeepValue<Model, Name>>] extends [never] ? never : Name;
}[DeepKeys<Model>];

export type TagCondition = "duplicate" | "empty_string";
export type TenonFormTagInputProps = {
  allowClear?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  allowSubmitWith?: readonly TagCondition[];
  feedbackTone?: "none" | "info" | "warning" | "error";
  mode?: never;
};
