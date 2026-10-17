import type { DeepKeys, DeepValue } from "@tanstack/react-form";
import type { ReactNode } from "react";

export type CascaderPrimitive = string | number | boolean;
type CascaderLabel =
  | { label: string; textValue?: string }
  | { label: ReactNode; textValue: string };
// Outside-model parent IDs need nonempty children; an empty array makes a selectable leaf.
export type TenonFormCascaderOption<Value extends CascaderPrimitive = CascaderPrimitive> =
  CascaderLabel & { disabled?: boolean } & (
      | { value: Value; children?: readonly TenonFormCascaderOption<Value>[] }
      | {
          value: CascaderPrimitive;
          children: readonly [TenonFormCascaderOption<Value>, ...TenonFormCascaderOption<Value>[]];
        }
    );

type ScalarName<Model> = {
  [Name in DeepKeys<Model>]: 0 extends 1 & DeepValue<Model, Name>
    ? never
    : [NonNullable<DeepValue<Model, Name>>] extends [never]
      ? never
      : [NonNullable<DeepValue<Model, Name>>] extends [CascaderPrimitive]
        ? Name
        : never;
}[DeepKeys<Model>];
type ArrayName<Model> = {
  [Name in DeepKeys<Model>]: 0 extends 1 & DeepValue<Model, Name>
    ? never
    : [NonNullable<DeepValue<Model, Name>>] extends [readonly (infer Item)[]]
      ? [Item] extends [never]
        ? never
        : [Item] extends [CascaderPrimitive]
          ? [Item[]] extends [NonNullable<DeepValue<Model, Name>>]
            ? Name
            : never
          : never
      : never;
}[DeepKeys<Model>];
export type CascaderFieldName<Model> = ScalarName<Model> | ArrayName<Model>;
type ValueAt<Model, Name extends DeepKeys<Model>> =
  NonNullable<DeepValue<Model, Name>> extends readonly (infer Item)[]
    ? Item
    : NonNullable<DeepValue<Model, Name>>;
export type CascaderValue<Model, Name extends DeepKeys<Model>> = (
  Name extends DeepKeys<Model> ? (value: ValueAt<Model, Name>) => void : never
) extends (value: infer Value) => void
  ? Extract<Value, CascaderPrimitive>
  : never;
type NullableName<Model> = {
  [Name in ScalarName<Model>]: null extends DeepValue<Model, Name> ? Name : never;
}[ScalarName<Model>];
type Mode<Model, Name extends DeepKeys<Model>> = (
  | {
      multiple: true;
      allowClear?: boolean;
      minSelected?: number;
      maxSelected?: number;
      maxTagCount?: number;
    }
  | {
      multiple?: false;
      allowClear?: [Name] extends [NullableName<Model>] ? boolean : false;
      minSelected?: never;
      maxSelected?: never;
      maxTagCount?: never;
    }
) &
  ([Name] extends [ArrayName<Model>]
    ? { multiple: true }
    : [Name] extends [ScalarName<Model>]
      ? { multiple?: false }
      : { multiple: never });
export type TenonFormCascaderProps<Model, Name extends DeepKeys<Model>> = {
  showSearch?: boolean;
  options: readonly TenonFormCascaderOption<CascaderValue<Model, Name>>[];
} & Mode<Model, Name>;
