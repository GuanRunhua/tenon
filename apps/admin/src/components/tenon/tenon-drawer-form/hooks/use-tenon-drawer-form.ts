import { createTenonOverlayFormHook } from "#/components/tenon/tenon-overlay-form/factories/tenon-overlay-form-hook.factory.ts";

// Creates the native form for one TenonDrawerForm interaction; only TenonDrawerForm accepts it.
export const useTenonDrawerForm = createTenonOverlayFormHook("drawer");
