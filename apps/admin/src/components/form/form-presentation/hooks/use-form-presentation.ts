import { createContext, useContext } from "react";
import { useShallow } from "zustand/react/shallow";

import { usePreferences } from "#/hooks/use-preferences.ts";
import type { FormPreferences } from "@tenon/contracts/schemas";

// Developer declarations deliberately allow widths outside the personal preference grid.
export type FormPresentationProfile = Omit<FormPreferences, "labelWidth"> & { labelWidth?: number };
export type ResolvedFormPresentation = Required<FormPresentationProfile>;
export const FORM_CONTROL_HEIGHTS = {
  small: "2rem",
  medium: "2.5rem",
  large: "3rem",
} satisfies Record<ResolvedFormPresentation["size"], string>;
export const DEFAULT_FORM_PRESENTATION: ResolvedFormPresentation = {
  layout: "horizontal",
  labelWidth: 112,
  labelAlign: "left",
  requiredMark: "default",
  variant: "outlined",
  size: "medium",
  labelWrap: "wrap",
  hasColon: true,
};
export const FormPresentationContext = createContext<FormPresentationProfile>({});

// Undefined inherits per property; false and explicit values equal to defaults remain intentional.
export function useFormPresentation() {
  const explicit = useContext(FormPresentationContext);
  // Each preference parse rebuilds `form`; shallow equality keeps colour previews from re-rendering fields.
  const personal = usePreferences(useShallow((state) => state.preferences.form));
  return {
    layout: explicit.layout ?? personal.layout ?? DEFAULT_FORM_PRESENTATION.layout,
    labelWidth: explicit.labelWidth ?? personal.labelWidth ?? DEFAULT_FORM_PRESENTATION.labelWidth,
    labelAlign: explicit.labelAlign ?? personal.labelAlign ?? DEFAULT_FORM_PRESENTATION.labelAlign,
    requiredMark:
      explicit.requiredMark ?? personal.requiredMark ?? DEFAULT_FORM_PRESENTATION.requiredMark,
    variant: explicit.variant ?? personal.variant ?? DEFAULT_FORM_PRESENTATION.variant,
    size: explicit.size ?? personal.size ?? DEFAULT_FORM_PRESENTATION.size,
    labelWrap: explicit.labelWrap ?? personal.labelWrap ?? DEFAULT_FORM_PRESENTATION.labelWrap,
    hasColon: explicit.hasColon ?? personal.hasColon ?? DEFAULT_FORM_PRESENTATION.hasColon,
  } satisfies ResolvedFormPresentation;
}
