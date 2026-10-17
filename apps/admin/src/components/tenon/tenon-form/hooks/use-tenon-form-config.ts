import { createContext, useContext } from "react";

import { DEFAULT_FORM_PRESENTATION } from "#/components/form/form-presentation/hooks/use-form-presentation.ts";
import type { FormPresentationProfile } from "#/components/form/form-presentation/hooks/use-form-presentation.ts";
import { useAppearance } from "#/hooks/use-appearance.ts";

import type { TenonDateConfig } from "../types/tenon-form-date.types.ts";
import type { UploadConfig } from "../types/tenon-form-upload.types.ts";

export type TenonDescriptionConfig =
  | { type?: "text"; position?: "label-block-end" | "control-block-end" }
  | { type: "tooltip"; position?: "label-inline-end" | "control-inline-end" };
// "auto" sizes horizontal labels to the form's widest natural label, up to a cap.
export type TenonFormConfig = Omit<FormPresentationProfile, "labelWidth"> & {
  labelWidth?: number | "auto";
  readOnly?: boolean;
  disabled?: boolean;
  description?: TenonDescriptionConfig;
  select?: { virtual?: boolean };
  cascader?: { showSearch?: boolean };
  checkboxGroup?: { orientation?: "vertical" | "horizontal" };
  radioGroup?: { optionStyle?: "radio" | "segment" };
  date?: TenonDateConfig;
  upload?: UploadConfig;
};
export const TenonFormConfigContext = createContext<TenonFormConfig>({});

// Tenon declarations resolve before the personal Form preference and project defaults; legacy
// FormPresentation scopes are a separate family and never apply here.
export function useTenonFormConfig() {
  const declaration = useContext(TenonFormConfigContext);
  const { appearance } = useAppearance();
  const personal = appearance.form;
  const layout = declaration.layout ?? personal.layout ?? DEFAULT_FORM_PRESENTATION.layout;
  // Tenon defaults to an automatic label column; a declared or personal width stays fixed.
  const labelWidth = declaration.labelWidth ?? personal.labelWidth ?? "auto";
  return {
    layout,
    labelWidth,
    labelAlign:
      declaration.labelAlign ?? personal.labelAlign ?? DEFAULT_FORM_PRESENTATION.labelAlign,
    requiredMark:
      declaration.requiredMark ?? personal.requiredMark ?? DEFAULT_FORM_PRESENTATION.requiredMark,
    variant: declaration.variant ?? personal.variant ?? DEFAULT_FORM_PRESENTATION.variant,
    size: declaration.size ?? personal.size ?? DEFAULT_FORM_PRESENTATION.size,
    // Horizontal auto labels never wrap by default: only labels beyond the cap are truncated.
    labelWrap:
      declaration.labelWrap ??
      personal.labelWrap ??
      (labelWidth === "auto" && layout === "horizontal"
        ? "ellipsis"
        : DEFAULT_FORM_PRESENTATION.labelWrap),
    hasColon: declaration.hasColon ?? personal.hasColon ?? DEFAULT_FORM_PRESENTATION.hasColon,
    readOnly: declaration.readOnly ?? false,
    disabled: declaration.disabled ?? false,
    description: declaration.description ?? { type: "text", position: "control-block-end" },
    select: { virtual: declaration.select?.virtual ?? false },
    cascader: { showSearch: declaration.cascader?.showSearch ?? true },
    date: declaration.date ?? {},
    upload: {
      ...declaration.upload,
      concurrency:
        declaration.upload?.concurrency === undefined ? 3 : declaration.upload.concurrency,
    },
    checkboxGroup: { orientation: declaration.checkboxGroup?.orientation ?? "vertical" },
    radioGroup: { optionStyle: declaration.radioGroup?.optionStyle ?? "radio" },
  };
}
