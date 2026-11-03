import type { DeepKeys, DeepValue } from "@tanstack/react-form";

type IsUnion<Value, Whole = Value> = Value extends Whole
  ? [Whole] extends [Value]
    ? false
    : true
  : never;

// The row of a complete mutable array of one ordinary object type, which add, remove and move can
// resize. Readonly arrays, tuples, row unions, array/Date/function rows and absent containers fail.
export type ListRow<Value> = [Value] extends [(infer Row)[]]
  ? [Row] extends [never]
    ? never
    : [Row] extends [object]
      ? true extends IsUnion<Row>
        ? never
        : [Row] extends [readonly unknown[] | Date | ((...args: never[]) => unknown)]
          ? never
          : [Row[]] extends [Value]
            ? Row
            : never
      : never
  : never;

// A first-layer List path: native indexed paths contain a bracket, so a name with one has an
// array ancestor.
export type ListFieldName<Model> = {
  [Name in DeepKeys<Model>]: Name extends `${string}[${string}`
    ? never
    : [ListRow<DeepValue<Model, Name>>] extends [never]
      ? never
      : Name;
}[DeepKeys<Model>];

// Only null and undefined mean an absent business identity; List checks present values at runtime.
export type ListRowIdentity = string | number | null | undefined;
export type ListRowKey<Row> =
  | {
      [Key in keyof Row & string]-?: [Row[Key]] extends [ListRowIdentity] ? Key : never;
    }[keyof Row & string]
  | ((row: Row) => ListRowIdentity);
