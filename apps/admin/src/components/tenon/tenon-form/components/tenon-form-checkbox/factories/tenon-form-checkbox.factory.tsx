import { useTranslation } from "react-i18next";

import type {
  BooleanFieldName,
  TenonFormCheckboxProps,
  TenonFormMember,
} from "../../../types/tenon-form-fields.types.ts";
import type { TenonFormItemComponent } from "../../tenon-form-item/tenon-form-item.tsx";
import {
  TenonFormCheckbox as CheckboxControl,
  formatCheckboxReadOnly,
} from "../tenon-form-checkbox.tsx";

// Binds Checkbox to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormCheckbox<Model>(TenonFormItem: TenonFormItemComponent<Model>) {
  const TenonFormCheckbox: TenonFormMember<
    Model,
    BooleanFieldName<Model>,
    TenonFormCheckboxProps
  > = ({ children, slotProps, renderReadOnly, ...options }) => {
    const { t } = useTranslation(["common"]);
    return (
      <TenonFormItem
        {...options}
        renderReadOnly={renderReadOnly ?? (({ value }) => formatCheckboxReadOnly(value, t))}
      >
        {({ field, controlProps }) => (
          <CheckboxControl field={field} controlProps={controlProps} slotProps={slotProps}>
            {children}
          </CheckboxControl>
        )}
      </TenonFormItem>
    );
  };
  return TenonFormCheckbox;
}
