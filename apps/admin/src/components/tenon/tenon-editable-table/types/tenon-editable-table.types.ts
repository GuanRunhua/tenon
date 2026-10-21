import type {
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from "@tanstack/react-form";
import type { ReactNode } from "react";
import type { z } from "zod";

import type { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import type {
  TenonFormOptions,
  TenonManagedSubmitMeta,
} from "#/components/tenon/tenon-form/types/tenon-form-feedback.types.ts";
import type {
  TenonTableDefinition,
  TenonTableProps,
} from "#/components/tenon/tenon-table/types/tenon-table.types.ts";
import type { ListPagination } from "@tenon/contracts";

import type { createEditableRowEditor } from "../factories/editable-row-editor.factory.ts";

// A completed business callback has no second success-receipt protocol.
export type TenonEditableTableCompletion = void | false | Promise<void | false>;

export type TenonEditableTableEditor<Name extends string = string> = {
  columnId: string;
  name: Name;
  render: () => ReactNode;
};

export type TenonEditableTableEditState = {
  canEdit: boolean;
  reason?: string;
  isDeleted?: boolean;
  submitDisabled?: boolean;
};

export type TenonEditableTableFormOptions<
  Model,
  OnMount extends undefined | FormValidateOrFn<Model>,
  OnChange extends undefined | FormValidateOrFn<Model>,
  OnChangeAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnBlur extends undefined | FormValidateOrFn<Model>,
  OnBlurAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnSubmit extends undefined | FormValidateOrFn<Model>,
  OnSubmitAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnDynamic extends undefined | FormValidateOrFn<Model>,
  OnDynamicAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnServer extends undefined | FormAsyncValidateOrFn<Model>,
  Data,
> = Omit<
  TenonFormOptions<
    Model,
    OnMount,
    OnChange,
    OnChangeAsync,
    OnBlur,
    OnBlurAsync,
    OnSubmit,
    OnSubmitAsync,
    OnDynamic,
    OnDynamicAsync,
    OnServer,
    Data
  >,
  "onSubmit" | "defaultValues"
> & {
  defaultValues: Model;
  onSubmitMeta: Data;
  onSubmit: (
    submission: Parameters<
      NonNullable<
        TenonFormOptions<
          Model,
          OnMount,
          OnChange,
          OnChangeAsync,
          OnBlur,
          OnBlurAsync,
          OnSubmit,
          OnSubmitAsync,
          OnDynamic,
          OnDynamicAsync,
          OnServer,
          Data
        >["onSubmit"]
      >
    >[0],
  ) => TenonEditableTableCompletion;
};

export type TenonEditableTableSession<
  Model,
  OnMount extends undefined | FormValidateOrFn<Model>,
  OnChange extends undefined | FormValidateOrFn<Model>,
  OnChangeAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnBlur extends undefined | FormValidateOrFn<Model>,
  OnBlurAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnSubmit extends undefined | FormValidateOrFn<Model>,
  OnSubmitAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnDynamic extends undefined | FormValidateOrFn<Model>,
  OnDynamicAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnServer extends undefined | FormAsyncValidateOrFn<Model>,
  Data,
> = {
  form: ReactFormExtendedApi<
    Model,
    OnMount,
    OnChange,
    OnChangeAsync,
    OnBlur,
    OnBlurAsync,
    OnSubmit,
    OnSubmitAsync,
    OnDynamic,
    OnDynamicAsync,
    OnServer,
    TenonManagedSubmitMeta<Data>
  >;
  fields: ReturnType<
    typeof useTenonFormFields<
      Model,
      OnMount,
      OnChange,
      OnChangeAsync,
      OnBlur,
      OnBlurAsync,
      OnSubmit,
      OnSubmitAsync,
      OnDynamic,
      OnDynamicAsync,
      OnServer,
      TenonManagedSubmitMeta<Data>
    >
  >;
  editor: ReturnType<typeof createEditableRowEditor<Model>>;
};

export type TenonEditableTableConfiguration<
  Row,
  Model,
  OnMount extends undefined | FormValidateOrFn<Model>,
  OnChange extends undefined | FormValidateOrFn<Model>,
  OnChangeAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnBlur extends undefined | FormValidateOrFn<Model>,
  OnBlurAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnSubmit extends undefined | FormValidateOrFn<Model>,
  OnSubmitAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnDynamic extends undefined | FormValidateOrFn<Model>,
  OnDynamicAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnServer extends undefined | FormAsyncValidateOrFn<Model>,
  Data,
> = {
  getFormOptions: (
    record: Row,
  ) => TenonEditableTableFormOptions<
    Model,
    OnMount,
    OnChange,
    OnChangeAsync,
    OnBlur,
    OnBlurAsync,
    OnSubmit,
    OnSubmitAsync,
    OnDynamic,
    OnDynamicAsync,
    OnServer,
    Data
  >;
  columns: (
    session: NoInfer<
      TenonEditableTableSession<
        Model,
        OnMount,
        OnChange,
        OnChangeAsync,
        OnBlur,
        OnBlurAsync,
        OnSubmit,
        OnSubmitAsync,
        OnDynamic,
        OnDynamicAsync,
        OnServer,
        Data
      >
    >,
    record: NoInfer<Row>,
  ) => readonly TenonEditableTableEditor[];
  getEditState?: (record: Row) => TenonEditableTableEditState;
};

export type TenonEditableTableProps<
  Definition extends TenonTableDefinition,
  Model,
  OnMount extends undefined | FormValidateOrFn<Model>,
  OnChange extends undefined | FormValidateOrFn<Model>,
  OnChangeAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnBlur extends undefined | FormValidateOrFn<Model>,
  OnBlurAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnSubmit extends undefined | FormValidateOrFn<Model>,
  OnSubmitAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnDynamic extends undefined | FormValidateOrFn<Model>,
  OnDynamicAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnServer extends undefined | FormAsyncValidateOrFn<Model>,
  Data,
  Pagination extends ListPagination = "offset",
> = TenonTableProps<Definition, Pagination> & {
  editable: TenonEditableTableConfiguration<
    z.output<NoInfer<Definition>["item"]>,
    Model,
    OnMount,
    OnChange,
    OnChangeAsync,
    OnBlur,
    OnBlurAsync,
    OnSubmit,
    OnSubmitAsync,
    OnDynamic,
    OnDynamicAsync,
    OnServer,
    Data
  >;
};
