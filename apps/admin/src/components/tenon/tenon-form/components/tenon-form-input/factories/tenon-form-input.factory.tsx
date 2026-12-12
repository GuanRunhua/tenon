import type {
  TenonFormInputProps,
  TenonFormMember,
  TextFieldName,
} from "../../../types/tenon-form-fields.types.ts";
import type { TenonFormItemComponent } from "../../tenon-form-item/tenon-form-item.tsx";
import { TenonFormInput as InputControl, formatInputReadOnly } from "../tenon-form-input.tsx";

// Binds Input to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormInput<Model>(TenonFormItem: TenonFormItemComponent<Model>) {
  const TenonFormInput: TenonFormMember<Model, TextFieldName<Model>, TenonFormInputProps> = ({
    type,
    placeholder,
    autoComplete,
    maxLength,
    autoFocus,
    passwordVisible,
    onPasswordVisibleChange,
    slotProps,
    renderReadOnly,
    ...options
  }) => {
    const attributes = { type, placeholder, autoComplete, maxLength, autoFocus };
    return (
      <TenonFormItem
        {...options}
        renderReadOnly={renderReadOnly ?? (({ value }) => formatInputReadOnly(value, type))}
      >
        {({ field, controlProps }) => (
          <InputControl
            field={field}
            controlProps={controlProps}
            {...attributes}
            passwordVisible={passwordVisible}
            onPasswordVisibleChange={onPasswordVisibleChange}
            slotProps={slotProps}
          />
        )}
      </TenonFormItem>
    );
  };
  return TenonFormInput;
}
