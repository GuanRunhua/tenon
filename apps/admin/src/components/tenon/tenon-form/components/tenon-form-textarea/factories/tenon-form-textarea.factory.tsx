import type {
  TenonFormMember,
  TenonFormTextareaProps,
  TextFieldName,
} from "../../../types/tenon-form-fields.types.ts";
import type { TenonFormItemComponent } from "../../tenon-form-item/tenon-form-item.tsx";
import {
  TenonFormTextarea as TextareaControl,
  formatTextareaReadOnly,
} from "../tenon-form-textarea.tsx";

// Binds Textarea to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormTextarea<Model>(TenonFormItem: TenonFormItemComponent<Model>) {
  const TenonFormTextarea: TenonFormMember<Model, TextFieldName<Model>, TenonFormTextareaProps> = ({
    placeholder,
    rows,
    maxLength,
    autoFocus,
    slotProps,
    renderReadOnly,
    ...options
  }) => {
    const attributes = { placeholder, rows, maxLength, autoFocus };
    return (
      <TenonFormItem
        {...options}
        renderReadOnly={renderReadOnly ?? (({ value }) => formatTextareaReadOnly(value))}
      >
        {({ field, controlProps }) => (
          <TextareaControl
            field={field}
            controlProps={controlProps}
            {...attributes}
            slotProps={slotProps}
          />
        )}
      </TenonFormItem>
    );
  };
  return TenonFormTextarea;
}
