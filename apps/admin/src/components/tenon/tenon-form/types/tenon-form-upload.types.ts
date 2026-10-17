import type { DeepKeys, DeepValue } from "@tanstack/react-form";

export type TenonFormUploadAttachment = {
  id: string | number;
  originalName: string;
  url: string;
  name?: string;
  size?: number;
  mimeType?: string;
  thumbnailUrl?: string;
};
type IsAny<Value> = 0 extends 1 & Value ? true : false;
type IsSingle<Value> =
  IsAny<Value> extends true
    ? false
    : [NonNullable<Value>] extends [never]
      ? false
      : [NonNullable<Value>] extends [TenonFormUploadAttachment]
        ? true
        : false;
// A variable-length array must accept arbitrary arrays of its own element type.
type IsMultiple<Value> =
  IsAny<Value> extends true
    ? false
    : [NonNullable<Value>] extends [never]
      ? false
      : [NonNullable<Value>] extends [readonly TenonFormUploadAttachment[]]
        ? number extends NonNullable<Value>["length"]
          ? [Item<Value>[]] extends [NonNullable<Value>]
            ? true
            : false
          : false
        : false;
export type UploadSingleFieldName<Model> = {
  [Name in DeepKeys<Model>]: IsSingle<DeepValue<Model, Name>> extends true ? Name : never;
}[DeepKeys<Model>];
export type UploadMultipleFieldName<Model> = {
  [Name in DeepKeys<Model>]: IsMultiple<DeepValue<Model, Name>> extends true ? Name : never;
}[DeepKeys<Model>];
export type UploadFieldName<Model> = UploadSingleFieldName<Model> | UploadMultipleFieldName<Model>;
type Item<Value> = NonNullable<Value> extends readonly (infer Entry)[] ? Entry : NonNullable<Value>;
type WritableItem<Model, Name extends DeepKeys<Model>> = (
  Name extends unknown ? (value: Item<DeepValue<Model, Name>>) => void : never
) extends (value: infer Entry) => void
  ? Entry
  : never;
type NullableSingleName<Model> = {
  [Name in UploadSingleFieldName<Model>]: null extends DeepValue<Model, Name> ? Name : never;
}[UploadSingleFieldName<Model>];
export type TenonFormUploadAdapter<Item> = (
  file: File,
  context: {
    signal: AbortSignal;
    onProgress: (progress: { loaded: number; total?: number }) => void;
  },
) => Promise<Item>;
export type UploadConfig = {
  accept?: string;
  maxFileSize?: number | null;
  maxFileCount?: number | null;
  concurrency?: number;
};
// Single removal writes null, so only a nullable name may opt in; array removal is always writable.
export type TenonFormUploadProps<Model, Name extends UploadFieldName<Model>> = {
  upload?: TenonFormUploadAdapter<WritableItem<Model, NoInfer<Name>> & TenonFormUploadAttachment>;
} & UploadConfig &
  ([Name] extends [UploadSingleFieldName<Model>]
    ? {
        multiple?: false;
        allowClear?: [Name] extends [NullableSingleName<Model>] ? boolean : false;
      }
    : [Name] extends [UploadMultipleFieldName<Model>]
      ? { multiple: true; allowClear?: boolean }
      : { multiple: never; allowClear?: false });
