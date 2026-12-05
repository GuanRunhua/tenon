import { createContext, useContext } from "react";

import type { TenonEditableTableEditState } from "../types/tenon-editable-table.types.ts";

type EditableTableContextValue = {
  isSealed: boolean;
  getEditState: (id: string) => TenonEditableTableEditState;
  edit: (id: string) => Promise<void>;
};
type EditableSessionContextValue = {
  id: string;
  isPending: boolean;
  canSave: boolean;
  canCancel: boolean;
  cancel: () => void;
};
export const EditableTableContext = createContext<EditableTableContextValue | undefined>(undefined);
export const EditableSessionContext = createContext<EditableSessionContextValue | undefined>(
  undefined,
);

export function useEditableTableContext(): EditableTableContextValue {
  const context = useContext(EditableTableContext);
  if (!context) {
    throw new Error("Editable row actions require TenonEditableTable");
  }
  return context;
}

export function useOptionalEditableSession() {
  return useContext(EditableSessionContext);
}
