import { createContext, useContext } from "react";
import type { ReactNode } from "react";

export type FieldPresentation = { label: ReactNode; isVisible: boolean };
export type TenonFormScope = {
  store: object;
  registerPresentation: (name: string, presentation: FieldPresentation) => () => void;
  // Rows with an automatic label width report their natural width and share the capped maximum.
  registerLabelWidth: (name: string, width: number) => () => void;
  autoLabelWidth: number;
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
