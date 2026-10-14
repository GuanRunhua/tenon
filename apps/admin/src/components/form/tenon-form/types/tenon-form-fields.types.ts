import type { DeepKeys, DeepValue, Updater } from "@tanstack/react-form";
import type { ComponentProps, ReactNode } from "react";

import type { Checkbox } from "#/components/ui/checkbox.tsx";
import type { Input } from "#/components/ui/input.tsx";
import type { Switch } from "#/components/ui/switch.tsx";
import type { Textarea } from "#/components/ui/textarea.tsx";

// Text controls write any string, so a leaf qualifies only when it accepts every string and holds
// nothing else besides a declared null or undefined; literal unions and branded strings use Select
// or a custom TenonFormItem.
export type TextFieldName<Model> = {
  [Name in DeepKeys<Model>]: [NonNullable<DeepValue<Model, Name>>] extends [string]
    ? [string] extends [NonNullable<DeepValue<Model, Name>>]
      ? Name
      : never
    : never;
}[DeepKeys<Model>];
// The same two-way test without distribution rejects a true-only leaf, which cannot take false.
export type BooleanFieldName<Model> = {
  [Name in DeepKeys<Model>]: [NonNullable<DeepValue<Model, Name>>] extends [boolean]
    ? [boolean] extends [NonNullable<DeepValue<Model, Name>>]
      ? Name
      : never
    : never;
}[DeepKeys<Model>];

// The native FieldApi parts a member control reads and writes; `form` carries the model type.
export type TenonFormFieldBinding<Model, Name extends DeepKeys<Model>> = {
  name: Name;
  form: { state: { values: Model } };
  state: { value: DeepValue<Model, Name> };
  handleChange: (updater: Updater<DeepValue<Model, Name>>) => void;
  handleBlur: () => void;
};

// Tenon sets these from the field binding and the field's own props, so a member's control slot
// cannot supply them.
type TenonOwnedControlKey =
  | "id"
  | "name"
  | "value"
  | "defaultValue"
  | "checked"
  | "defaultChecked"
  | "readOnly"
  | "disabled"
  | "required"
  | "aria-invalid"
  | "aria-describedby"
  | "aria-labelledby"
  | "aria-required";

type InputProps = ComponentProps<typeof Input>;
type InputTopLevelKey = "placeholder" | "autoComplete" | "maxLength" | "autoFocus";
export type TenonFormInputProps = Pick<InputProps, InputTopLevelKey> & {
  // Numbers belong to NumberInput, so Input keeps the text-entry types.
  type?: "text" | "email" | "password" | "url" | "tel" | "search";
  slotProps?: { control?: Omit<InputProps, TenonOwnedControlKey | InputTopLevelKey | "type"> };
};

type TextareaProps = ComponentProps<typeof Textarea>;
type TextareaTopLevelKey = "placeholder" | "rows" | "maxLength" | "autoFocus";
export type TenonFormTextareaProps = Pick<TextareaProps, TextareaTopLevelKey> & {
  slotProps?: { control?: Omit<TextareaProps, TenonOwnedControlKey | TextareaTopLevelKey> };
};

// Inline text renders beside the control and joins its accessible name.
export type TenonFormCheckboxProps = {
  children?: ReactNode;
  slotProps?: {
    control?: Omit<ComponentProps<typeof Checkbox>, TenonOwnedControlKey | "children">;
  };
};
// The field size selects the Switch size, so the slot cannot set it.
export type TenonFormSwitchProps = {
  children?: ReactNode;
  slotProps?: {
    control?: Omit<ComponentProps<typeof Switch>, TenonOwnedControlKey | "children" | "size">;
  };
};
