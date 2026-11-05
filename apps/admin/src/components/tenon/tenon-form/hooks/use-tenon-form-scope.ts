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
export type FormDraftRegistration = {
  notify: () => void;
  unregister: () => void;
};
// A step workflow inside a protected form reports its current step when the form's draft stays
// with its page tab, and returns to that step when the draft replays.
export type TenonFormDraftStep = {
  read: () => string | undefined;
  restore: (stepId: string) => void;
};
// One submission through the form, for a workflow that reads its business outcome itself.
export type TenonFormSubmitStatus = {
  // The native submission attempt it started; undefined when an unfinished draft stopped it first.
  submissionAttempt: number | undefined;
  // Whether the live attempt failed natively or captured a failure, as submit() resolves.
  isFailed: boolean;
};
export type TenonFormScope = {
  store: object;
  // The form's one structured server-feedback source, read by fields, summary and workflows.
  serverFeedback: ServerFeedback;
  checkDrafts: (names?: readonly string[]) => ReadonlySet<string>;
  // Whether any mounted control holds an unfinished draft. Unlike checkDrafts, it reports nothing
  // and requests no focus, so a close decision can ask it.
  hasAnyDraft: () => boolean;
  reset: () => void;
  // Marks a completed workflow's form settled: page protection reads it clean until its next reset.
  markSettled: () => void;
  // Submits through the form and resolves whether the current attempt failed. The caller positions
  // a failure, such as a step activating its owner, then calls focusErrors; only a plain form's
  // native rejection asks for focus here, before it propagates.
  submit: () => Promise<boolean>;
  // submit() that also tells which native attempt ran, so its owner can read that attempt's outcome.
  submitWithStatus: () => Promise<TenonFormSubmitStatus>;
  focusErrors: (names?: ReadonlySet<string>) => void;
  // Lists the named fields' unrendered/hidden issues before any submission, then focuses errors.
  revealErrors: (names: readonly string[]) => void;
  registerReset: (listener: () => void) => () => void;
  registerPresentation: (name: string, presentation: FieldPresentation) => () => void;
  // Rows with an automatic label width report their natural width and share the capped maximum.
  registerLabelWidth: (name: string, width: number, group: string) => () => void;
  autoLabelWidths: ReadonlyMap<string, number>;
  registerDraft: (name: string, probe: FieldDraftProbe) => FormDraftRegistration;
  // Local-only changes invalidate workflow readers without copying field/model state.
  getDraftRevision: () => number;
  subscribeDrafts: (listener: () => void) => () => void;
  // Whether the field's mounted control holds an unfinished draft; false without one.
  hasDraft: (name: string) => boolean;
  getDraftError: (name: string) => string | undefined;
  // Work that cannot outlive the mounted control, such as an upload in progress, keeps a page
  // tab from retaining the form's input, so leaving asks instead. The probe is read when needed;
  // registration returns its removal.
  registerLocalWork: (isActive: () => boolean) => () => void;
  registerDraftStep: (step: TenonFormDraftStep) => () => void;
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
  // Whether the workflow lock also presents controls as disabled. Steps disable a locked panel; an
  // overlay keeps its controls enabled, readable and focused and blocks their edits itself.
  disablesWhenLocked: true,
  canInteract: (): boolean => true,
  ownsField: (_name: string): boolean => true,
};
// Whether a protected form here can keep its unsaved input with its page tab. Overlays turn it off
// for everything they render: their forms always ask before a departure discards them.
export const TenonFormRetentionContext = createContext(true);

// Workflow presentation is independent of business hidden/readOnly/disabled declarations.
export const TenonFormStepContext = createContext(TENON_FORM_IDLE_STEP);

// Form-owned adapters use a live guard as well as rendered disabled props for late popup events.
export function useTenonFormInteraction() {
  return useContext(TenonFormStepContext);
}

// Whether the workflow around a Form presents a form-level server failure itself, such as an
// overlay's unconfirmed-write warning, so the Form's summary leaves it out. A Form nested inside
// presents every failure of its own.
export const TenonFormPresentedFailureContext = createContext<(failure: unknown) => boolean>(
  () => false,
);
