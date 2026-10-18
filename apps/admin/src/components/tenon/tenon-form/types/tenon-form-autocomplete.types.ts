import type { Autocomplete } from "@base-ui/react/autocomplete";
import type { ComponentProps } from "react";

import type { ComboboxContent } from "#/components/ui/combobox.tsx";

type NativeRoot = Autocomplete.Root.Props<string>;
type RootKeys = "filter" | "locale" | "onValueChange" | "onOpenChange" | "onItemHighlighted";
type RootSlot = Pick<NativeRoot, RootKeys> & {
  [Key in Exclude<keyof NativeRoot, RootKeys>]?: never;
};
type OwnedInput =
  | "id"
  | "name"
  | "value"
  | "defaultValue"
  | "onChange"
  | "onInput"
  | "type"
  | "render"
  | "children"
  | "form"
  | "readOnly"
  | "disabled"
  | "required"
  | "aria-invalid"
  | "aria-labelledby"
  | "aria-describedby"
  | "aria-required";
type InputAttributes = "placeholder" | "autoComplete" | "maxLength" | "autoFocus";
type ControlSlot = Omit<Autocomplete.Input.Props, OwnedInput | InputAttributes> & {
  [Key in OwnedInput | InputAttributes]?: never;
};
type OwnedPopup =
  | "children"
  | "render"
  | "ref"
  | "id"
  | "anchor"
  | "initialFocus"
  | "finalFocus"
  | "onBlur";
type PopupSlot = Omit<ComponentProps<typeof ComboboxContent>, OwnedPopup> & {
  [Key in OwnedPopup]?: never;
};

export type TenonFormAutoCompleteProps = Pick<Autocomplete.Input.Props, InputAttributes> & {
  // Items are unique strings supplied by the caller; membership never constrains the text model.
  items: string[];
  loading?: boolean;
  allowClear?: boolean;
  slotProps?: { root?: RootSlot; control?: ControlSlot; popup?: PopupSlot };
};
