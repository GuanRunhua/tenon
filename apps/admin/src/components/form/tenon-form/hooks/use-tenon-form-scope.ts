import { createContext, useContext } from "react";
import type { ReactNode } from "react";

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
