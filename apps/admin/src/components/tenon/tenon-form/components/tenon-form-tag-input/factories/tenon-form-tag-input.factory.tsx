import type { DeepValue, FieldAsyncValidateOrFn, FieldValidateOrFn } from "@tanstack/react-form";
import { use } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";

import { LazyBoundary } from "#/components/feedback/lazy-boundary/lazy-boundary.tsx";
import { createLazyModuleLoader } from "#/lib/factories/lazy-module.factory.ts";

import { useFieldValidity } from "../../../hooks/use-field-validity.ts";
import { useTenonFormConfig } from "../../../hooks/use-tenon-form-config.ts";
import type { TenonFormFieldOptions } from "../../../types/tenon-form-fields.types.ts";
import type { TagFieldName, TenonFormTagInputProps } from "../../../types/tenon-form-tag.types.ts";
import { getTagConditions, readTags } from "../../../utils/tag-value.util.ts";
import { TenonFormControlFallback } from "../../tenon-form-control-fallback/tenon-form-control-fallback.tsx";
import type {
  TenonFormItemComponent,
  TenonFormMemberHost,
} from "../../tenon-form-item/tenon-form-item.tsx";
import { TagInputReadOnly } from "../components/tag-input-read-only/tag-input-read-only.tsx";
import type { TenonFormTagInput } from "../tenon-form-tag-input.tsx";

const tagInputModuleLoader = createLazyModuleLoader(() => import("../tenon-form-tag-input.tsx"));

function LazyTagInputControl<Model, Name extends TagFieldName<Model>>(
  props: ComponentProps<typeof TenonFormTagInput<Model, Name>>,
) {
  const { TenonFormTagInput: Control } = use(tagInputModuleLoader.load());
  return <Control {...props} />;
}

// Binds TagInput to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormTagInput<Model>(
  form: TenonFormMemberHost<Model>,
  TenonFormItem: TenonFormItemComponent<Model>,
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
          <LazyBoundary
            fallback={<TenonFormControlFallback />}
            variant="inline"
            onRetry={tagInputModuleLoader.reset}
          >
            <LazyTagInputControl
              key={`${options.name}:${validity.retirement}:${isEditable}`}
              field={field}
              controlProps={controlProps}
              validity={validity}
              allowClear={allowClear}
              feedbackTone={feedbackTone}
              placeholder={placeholder}
              autoFocus={autoFocus}
            />
          </LazyBoundary>
        )}
      </TenonFormItem>
    );
  }
  return TenonFormTagInput;
}
