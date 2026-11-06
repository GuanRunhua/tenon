import type {
  DeepValue,
  FieldAsyncValidateOrFn,
  FieldValidateOrFn,
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from "@tanstack/react-form";
import { useTranslation } from "react-i18next";

import { useFieldValidity } from "../../../hooks/use-field-validity.ts";
import { useTenonFormConfig } from "../../../hooks/use-tenon-form-config.ts";
import type { TenonFormFieldOptions } from "../../../types/tenon-form-fields.types.ts";
import type { TagFieldName, TenonFormTagInputProps } from "../../../types/tenon-form-tag.types.ts";
import { getTagConditions, readTags } from "../../../utils/tag-value.util.ts";
import type { TenonFormItemComponent } from "../../tenon-form-item/tenon-form-item.tsx";
import { TagInputReadOnly } from "../components/tag-input-read-only/tag-input-read-only.tsx";
import { TenonFormTagInput as TagInputControl } from "../tenon-form-tag-input.tsx";

// Binds TagInput to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormTagInput<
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
  // The validity stays mounted outside presentation so hidden/read-only values keep their restrictions.
  function TenonFormTagInput<
    const Name extends TagFieldName<Model>,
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
      TenonFormTagInputProps,
  ) {
    const { t } = useTranslation(["common"]);
    const profile = useTenonFormConfig();
    const {
      allowClear,
      allowSubmitWith = ["duplicate", "empty_string"],
      feedbackTone,
      placeholder,
      autoFocus,
      validators,
      renderReadOnly,
      ...options
    } = props;
    const isEditable =
      !options.hidden &&
      !(options.readOnly ?? profile.readOnly) &&
      !(options.disabled ?? profile.disabled);
    const validity = useFieldValidity(form, options.name, {
      kind: "constraint",
      check: (value, draft) => {
        if (isEditable && draft.trim()) {
          return t("form.tags.pending");
        }
        const blocked = getTagConditions(readTags(value)).filter(
          (condition) => !allowSubmitWith.includes(condition),
        );
        return blocked.length
          ? blocked.map((condition) => t(`form.tags.blocked_${condition}`)).join(" · ")
          : undefined;
      },
      activation: "submit",
    });
    return (
      <TenonFormItem
        {...options}
        validators={{ ...validators, ...validity.validators<Model, Name>(validators) }}
        validity={validity}
        renderReadOnly={
          renderReadOnly ?? (({ value }) => <TagInputReadOnly value={value} tone={feedbackTone} />)
        }
      >
        {({ field, controlProps }) => (
          <TagInputControl
            key={`${options.name}:${validity.retirement}:${isEditable}`}
            field={field}
            controlProps={controlProps}
            validity={validity}
            allowClear={allowClear}
            feedbackTone={feedbackTone}
            placeholder={placeholder}
            autoFocus={autoFocus}
          />
        )}
      </TenonFormItem>
    );
  }
  return TenonFormTagInput;
}
