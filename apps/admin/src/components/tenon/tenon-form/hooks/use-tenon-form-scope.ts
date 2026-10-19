import { createContext, useContext } from "react";
import type { ReactNode } from "react";

import type { ServerFeedback } from "../utils/server-feedback.util.ts";

export type FieldPresentation = { label: ReactNode; isVisible: boolean };
// A control whose visible text can be an unfinished draft, such as a lone "-" in a NumberInput,
// reports it so a submit through the form stops before business submission.
export type FieldDraftProbe = {
  hasDraft: () => boolean;
  reportDraft: () => void;
  getError?: () => string | undefined;
};
export type TenonFormScope = {
  store: object;
  // The form's one structured server-feedback source, read by fields, summary and workflows.
  serverFeedback: ServerFeedback;
  checkDrafts: (names?: readonly string[]) => ReadonlySet<string>;
  reset: () => void;
  // Submits through the form and resolves whether the current attempt failed. The caller positions
  // a failure, such as a step activating its owner, then calls focusErrors; only a plain form's
  // native rejection asks for focus here, before it propagates.
  submit: () => Promise<boolean>;
  focusErrors: (names?: ReadonlySet<string>) => void;
  // Lists the named fields' unrendered/hidden issues before any submission, then focuses errors.
  revealErrors: (names: readonly string[]) => void;
  registerReset: (listener: () => void) => () => void;
  registerPresentation: (name: string, presentation: FieldPresentation) => () => void;
  // Rows with an automatic label width report their natural width and share the capped maximum.
  registerLabelWidth: (name: string, width: number) => () => void;
  autoLabelWidth: number;
  registerDraft: (name: string, probe: FieldDraftProbe) => () => void;
  // Whether the field's mounted control holds an unfinished draft; false without one.
  hasDraft: (name: string) => boolean;
  getDraftError: (name: string) => string | undefined;
};
export const TenonFormContext = createContext<TenonFormScope | null>(null);

// A bound family may only render beneath the same native instance's semantic form.
export function useTenonFormScope(store: object) {
  const scope = useContext(TenonFormContext);
  if (!scope || scope.store !== store) {
    throw new Error("Tenon form fields require TenonForm with the same useForm instance");
  }
  return scope;
}

// Outside a step, and in a form nested within one, every field is active and interactive.
export const TENON_FORM_IDLE_STEP = {
  isActive: true,
  isLocked: false,
  canInteract: (): boolean => true,
  ownsField: (_name: string): boolean => true,
};
// Workflow presentation is independent of business hidden/readOnly/disabled declarations.
export const TenonFormStepContext = createContext(TENON_FORM_IDLE_STEP);

// Form-owned adapters use a live guard as well as rendered disabled props for late popup events.
export function useTenonFormInteraction() {
  return useContext(TenonFormStepContext);
}
