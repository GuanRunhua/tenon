import { TenonOverlayForm } from "#/components/tenon/tenon-overlay-form/tenon-overlay-form.tsx";
import type { TenonOverlayFormProps } from "#/components/tenon/tenon-overlay-form/types/tenon-overlay-form.types.ts";

export type TenonDrawerFormProps<Model> = TenonOverlayFormProps<Model, "drawer">;

// A right-side floating 480px form panel for one opened interaction, with a form from
// useTenonDrawerForm. Narrow screens use the available width inside the float gap.
export function TenonDrawerForm<Model>(props: TenonDrawerFormProps<Model>) {
  return <TenonOverlayForm kind="drawer" {...props} />;
}
