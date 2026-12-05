import { createContext, useContext } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

import type {
  TablePresentationActions,
  TableRowFeedbackState,
} from "../types/table-actions.types.ts";

export const TableActionsContext = createContext<TablePresentationActions | undefined>(undefined);
const EMPTY_STORE = createStore<TableRowFeedbackState>(() => ({
  flashRowId: undefined,
  busyRowId: undefined,
}));
// Each row observes only its two flags, so another row's feedback cannot rerender it.
export function useTableRowFeedback(rowId: string) {
  const actions = useContext(TableActionsContext);
  const store = actions?.store ?? EMPTY_STORE;
  const isFlashing = useStore(store, (state) => state.flashRowId === rowId);
  const isBusy = useStore(store, (state) => state.busyRowId === rowId);
  return { isFlashing, isBusy };
}
