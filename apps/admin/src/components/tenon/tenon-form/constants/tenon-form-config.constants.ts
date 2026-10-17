import type { TenonDescriptionConfig, TenonFormConfig } from "../hooks/use-tenon-form-config.ts";

// The kind each description position belongs to.
export const TENON_DESCRIPTION_POSITION_KINDS = {
  "label-block-end": "text",
  "control-block-end": "text",
  "label-inline-end": "tooltip",
  "control-inline-end": "tooltip",
} satisfies Record<
  NonNullable<TenonDescriptionConfig["position"]>,
  NonNullable<TenonDescriptionConfig["type"]>
>;

// The shadcn control scale (Button/Select sm, default, lg), so default Tenon fields match shadcn
// and antd at 32px. Legacy FormPresentation keeps 2/2.5/3rem until its forms migrate to Tenon.
export const TENON_FORM_CONTROL_HEIGHTS = {
  small: "1.75rem",
  medium: "2rem",
  large: "2.25rem",
} satisfies Record<NonNullable<TenonFormConfig["size"]>, string>;

// Automatic label columns stop at the personal preference maximum; longer labels are truncated.
export const TENON_AUTO_LABEL_WIDTH_MAX = 240;
