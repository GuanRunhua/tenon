import type {
  DeepValue,
  FieldAsyncValidateOrFn,
  FieldValidateOrFn,
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from "@tanstack/react-form";
import { useLayoutEffect } from "react";

import { useTenonFormConfig } from "../../../hooks/use-tenon-form-config.ts";
import { useTenonFormScope } from "../../../hooks/use-tenon-form-scope.ts";
import { useUploadField } from "../../../hooks/use-upload-field.ts";
import type { TenonFormFieldOptions } from "../../../types/tenon-form-fields.types.ts";
import type {
  UploadFieldName,
  TenonFormUploadProps,
} from "../../../types/tenon-form-upload.types.ts";
import type { TenonFormItemComponent } from "../../tenon-form-item/tenon-form-item.tsx";
import { TenonFormUpload as UploadControl, isUploadFieldValue } from "../tenon-form-upload.tsx";

// Binds Upload to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormUpload<
  Model,
  FormOnMount extends undefined | FormValidateOrFn<Model>,
  FormOnChange extends undefined | FormValidateOrFn<Model>,
  FormOnChangeAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnBlur extends undefined | FormValidateOrFn<Model>,
  FormOnBlurAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnSubmit extends undefined | FormValidateOrFn<Model>,
  FormOnSubmitAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnDynamic extends undefined | FormValidateOrFn<Model>,
  FormOnDynamicAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnServer extends undefined | FormAsyncValidateOrFn<Model>,
  SubmitMeta,
>(
  form: ReactFormExtendedApi<
    Model,
    FormOnMount,
    FormOnChange,
    FormOnChangeAsync,
    FormOnBlur,
    FormOnBlurAsync,
    FormOnSubmit,
    FormOnSubmitAsync,
    FormOnDynamic,
    FormOnDynamicAsync,
    FormOnServer,
    SubmitMeta
  >,
  TenonFormItem: TenonFormItemComponent<
    Model,
    FormOnMount,
    FormOnChange,
    FormOnChangeAsync,
    FormOnBlur,
    FormOnBlurAsync,
    FormOnSubmit,
    FormOnSubmitAsync,
    FormOnDynamic,
    FormOnDynamicAsync,
    FormOnServer,
    SubmitMeta
  >,
) {
  // Upload owns only temporary attempts; native Item keeps canonical values and business validation.
  function TenonFormUpload<
    const Name extends UploadFieldName<Model>,
    OnMount extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnChange extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnChangeAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnBlur extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnBlurAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnSubmit extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnSubmitAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnDynamic extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnDynamicAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  >(
    props: TenonFormFieldOptions<
      Model,
      Name,
      OnMount,
      OnChange,
      OnChangeAsync,
      OnBlur,
      OnBlurAsync,
      OnSubmit,
      OnSubmitAsync,
      OnDynamic,
      OnDynamicAsync
    > &
      TenonFormUploadProps<Model, Name>,
  ) {
    const config = useTenonFormConfig();
    const {
      name,
      upload,
      multiple = false,
      allowClear = false,
      accept,
      maxFileSize,
      maxFileCount,
      concurrency,
      renderReadOnly,
      validators,
      ...item
    } = props;
    const readOnly = props.readOnly ?? config.readOnly;
    const disabled = props.disabled ?? config.disabled;
    // Types allow single allowClear only on nullable names, so runtime never infers nullability.
    const canRemove = multiple || allowClear;
    const limits = {
      multiple,
      accept: accept ?? config.upload.accept,
      maxFileSize: maxFileSize === undefined ? config.upload.maxFileSize : maxFileSize,
      maxFileCount: maxFileCount === undefined ? config.upload.maxFileCount : maxFileCount,
      concurrency: concurrency === undefined ? config.upload.concurrency : concurrency,
    };
    const controller = useUploadField({
      form,
      name,
      limits,
      upload,
      canRemove,
      isEditable: !readOnly && !disabled && !props.hidden,
      read: () => form.getFieldValue(name),
      write: (value) => {
        if (isUploadFieldValue<Model, Name>(value, multiple, canRemove)) {
          form.setFieldValue(name, value);
        }
      },
      getMeta: () => form.getFieldMeta(name),
      setMeta: (updater) => form.setFieldMeta(name, updater),
    });
    // Queued, uploading or failed attempts exist only in this mounted control, so a page tab
    // cannot keep them: while any remain, leaving the page asks.
    const { registerLocalWork } = useTenonFormScope(form.store);
    const { queue } = controller;
    const hasQueuedWork = controller.items.length > 0;
    useLayoutEffect(
      () => (hasQueuedWork ? registerLocalWork(() => queue.getItems().length > 0) : undefined),
      [registerLocalWork, queue, hasQueuedWork],
    );
    return (
      <TenonFormItem
        {...item}
        name={name}
        validators={{
          ...validators,
          ...controller.validity.validators<Model, Name>(validators),
        }}
        validity={controller.validity}
        renderReadOnly={
          renderReadOnly ??
          (({ value }) => (
            <UploadControl
              key={`${name}:${controller.retirement}`}
              controller={controller}
              value={value}
              multiple={multiple}
              allowClear={allowClear}
              canRemove={canRemove}
              readOnly
              disabled={disabled}
            />
          ))
        }
      >
        {({ field, controlProps }) => (
          <UploadControl
            key={`${name}:${controller.retirement}`}
            controller={controller}
            value={field.state.value}
            multiple={multiple}
            accept={limits.accept}
            allowClear={allowClear}
            canRemove={canRemove}
            controlProps={controlProps}
            // The declared state; the view adds the workflow lock itself and keeps its queue shown.
            disabled={disabled}
            onBlur={field.handleBlur}
          />
        )}
      </TenonFormItem>
    );
  }
  return TenonFormUpload;
}
