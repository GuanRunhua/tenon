import type { StoreApi } from "zustand/vanilla";

// Shared row feedback belongs to the table, independently of any dialog-opening implementation.
export type TableRowFeedbackState = {
  flashRowId: string | undefined;
  busyRowId: string | undefined;
};

export type TablePresentationActions = {
  store: StoreApi<TableRowFeedbackState>;
  registerTable: (element: HTMLDivElement | null) => void;
  returnFocus: (rowId?: string, captured?: HTMLElement | null) => HTMLElement | null;
};
