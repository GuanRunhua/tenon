import { TenonOverlayForm } from "#/components/tenon/tenon-overlay-form/tenon-overlay-form.tsx";
import type { TenonOverlayFormProps } from "#/components/tenon/tenon-overlay-form/types/tenon-overlay-form.types.ts";

export type TenonDialogFormProps<Model> = TenonOverlayFormProps<Model, "dialog">;

// A centered 480px form popup for one opened interaction, with a form from useTenonDialogForm.
export function TenonDialogForm<Model>(props: TenonDialogFormProps<Model>) {
  return <TenonOverlayForm kind="dialog" {...props} />;
}
