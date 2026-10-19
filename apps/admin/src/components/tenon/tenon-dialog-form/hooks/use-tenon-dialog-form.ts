import { createTenonOverlayFormHook } from "#/components/tenon/tenon-overlay-form/factories/tenon-overlay-form-hook.factory.ts";

// Creates the native form for one TenonDialogForm interaction; only TenonDialogForm accepts it.
export const useTenonDialogForm = createTenonOverlayFormHook("dialog");
