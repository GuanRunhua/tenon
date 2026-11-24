import { createContext, useContext } from "react";

import { DEFAULT_FORM_PRESENTATION } from "#/components/form/form-presentation/hooks/use-form-presentation.ts";
import type { FormPresentationProfile } from "#/components/form/form-presentation/hooks/use-form-presentation.ts";

import { TENON_AUTO_LABEL_WIDTH_MAX } from "../constants/tenon-form-config.constants.ts";
import type { TenonDateConfig } from "../types/tenon-form-date.types.ts";
import type { UploadConfig } from "../types/tenon-form-upload.types.ts";

export type TenonDescriptionConfig =
  | { type?: "text"; position?: "label-block-end" | "control-block-end" }
  | { type: "tooltip"; position?: "label-inline-end" | "control-inline-end" };
// "auto" sizes horizontal labels to their group's widest natural label, up to a cap.
export type TenonFormConfig = Omit<FormPresentationProfile, "labelWidth"> & {
  labelWidth?: number | "auto";
  labelGroup?: string;
  labelWidthMax?: number;
  stepperOrientation?: "horizontal" | "vertical";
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
// The control sizes: the personal preference scale plus xl (40px), which only code declares.
export type TenonFormSize = NonNullable<TenonFormConfig["size"]> | "xl";
// What TenonForm and TenonFormConfigProvider declare in code; the root configuration and personal
// preferences keep TenonFormConfig, without xl.
export type TenonFormDeclaration = Omit<TenonFormConfig, "size"> & { size?: TenonFormSize };
export const TenonFormConfigContext = createContext<TenonFormDeclaration>({});

// Tenon declarations, including the root input, resolve before project defaults; legacy
// FormPresentation scopes are a separate family and never apply here.
export function useTenonFormConfig() {
  const declaration = useContext(TenonFormConfigContext);
  const layout = declaration.layout ?? DEFAULT_FORM_PRESENTATION.layout;
  // Tenon defaults to an automatic label column; a declared or personal width stays fixed.
  const labelWidth = declaration.labelWidth ?? "auto";
  return {
    layout,
    stepperOrientation: declaration.stepperOrientation ?? "horizontal",
    labelWidth,
    labelGroup: declaration.labelGroup ?? "",
    labelWidthMax: declaration.labelWidthMax ?? TENON_AUTO_LABEL_WIDTH_MAX,
    labelAlign: declaration.labelAlign ?? DEFAULT_FORM_PRESENTATION.labelAlign,
    requiredMark: declaration.requiredMark ?? DEFAULT_FORM_PRESENTATION.requiredMark,
    variant: declaration.variant ?? DEFAULT_FORM_PRESENTATION.variant,
    size: declaration.size ?? DEFAULT_FORM_PRESENTATION.size,
    // Horizontal auto labels never wrap by default: only labels beyond the cap are truncated.
    labelWrap:
      declaration.labelWrap ??
      (labelWidth === "auto" && layout === "horizontal"
        ? "ellipsis"
        : DEFAULT_FORM_PRESENTATION.labelWrap),
    hasColon: declaration.hasColon ?? DEFAULT_FORM_PRESENTATION.hasColon,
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
