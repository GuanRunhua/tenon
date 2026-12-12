import { useTranslation } from "react-i18next";

import type {
  BooleanFieldName,
  TenonFormMember,
  TenonFormSwitchProps,
} from "../../../types/tenon-form-fields.types.ts";
import type { TenonFormItemComponent } from "../../tenon-form-item/tenon-form-item.tsx";
import { TenonFormSwitch as SwitchControl, formatSwitchReadOnly } from "../tenon-form-switch.tsx";

// Binds Switch to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormSwitch<Model>(TenonFormItem: TenonFormItemComponent<Model>) {
  const TenonFormSwitch: TenonFormMember<Model, BooleanFieldName<Model>, TenonFormSwitchProps> = ({
    children,
    slotProps,
    renderReadOnly,
    ...options
  }) => {
    const { t } = useTranslation(["common"]);
    return (
      <TenonFormItem
        {...options}
        renderReadOnly={renderReadOnly ?? (({ value }) => formatSwitchReadOnly(value, t))}
      >
        {({ field, controlProps }) => (
          <SwitchControl field={field} controlProps={controlProps} slotProps={slotProps}>
            {children}
          </SwitchControl>
        )}
      </TenonFormItem>
    );
  };
  return TenonFormSwitch;
}
