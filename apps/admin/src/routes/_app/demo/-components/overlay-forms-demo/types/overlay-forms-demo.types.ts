import type { TenonDialogFormProps } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";

// The page's form presentation as the overlays take it: without readOnly and disabled, which each
// overlay sets for its own workflow.
export type OverlayDemoFormConfig = NonNullable<TenonDialogFormProps<unknown>["formConfig"]>;
