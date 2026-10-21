// One awaited business callback's result, distinct from native submit settlement and write ACK.
export type TenonFormSubmitOutcome = "completed" | "kept-open" | "captured-failure" | "escaped";
