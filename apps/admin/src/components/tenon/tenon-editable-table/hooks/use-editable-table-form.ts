import type { FormAsyncValidateOrFn, FormValidateOrFn } from "@tanstack/react-form";
import { useState } from "react";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import {
  getFormSubmitOutcomes,
  runFormSubmit,
} from "#/components/tenon/tenon-form/utils/form-submit-outcome.util.ts";
import type { FormSubmitOutcomes } from "#/components/tenon/tenon-form/utils/form-submit-outcome.util.ts";

import { createEditableRowEditor } from "../factories/editable-row-editor.factory.ts";
import type {
  TenonEditableTableConfiguration,
  TenonEditableTableSession,
  TenonEditableTableEditor,
} from "../types/tenon-editable-table.types.ts";

// The keyed session owner uses fixed native hooks; business configuration never supplies a hook.
export function useEditableTableForm<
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
>(
  configuration: TenonEditableTableConfiguration<
    Row,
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
  record: NoInfer<Row>,
): {
  session: TenonEditableTableSession<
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
  editors: readonly TenonEditableTableEditor[];
  outcomes: FormSubmitOutcomes;
} {
  const options = configuration.getFormOptions(record);
  // A new object from the latest options factory must not move this generation's entry baseline.
  const [defaultValues] = useState(() => options.defaultValues);
  const form = useTenonForm({
    ...options,
    defaultValues,
    onSubmit: (submission) => runFormSubmit(options.onSubmit, submission),
  });
  const outcomes = getFormSubmitOutcomes(form);
  const fields = useTenonFormFields(form);
  const session = { form, fields, editor: createEditableRowEditor<Model>() };
  return { session, editors: configuration.columns(session, record), outcomes };
}
