import { createContext, useContext } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

import type { TableActions } from "./use-table-actions.ts";

export const TableActionsContext = createContext<TableActions | undefined>(undefined);
const EMPTY_STORE = createStore<{ flashRowId: string | undefined; busyRowId: string | undefined }>(
  () => ({ flashRowId: undefined, busyRowId: undefined }),
);
// Each row observes only its two flags, so another row's feedback cannot rerender it.
export function useTableRowState(rowId: string) {
  const actions = useContext(TableActionsContext);
  const store = actions?.store ?? EMPTY_STORE;
  const isFlashing = useStore(store, (state) => state.flashRowId === rowId);
  const isBusy = useStore(store, (state) => state.busyRowId === rowId);
  return { isFlashing, isBusy };
}
