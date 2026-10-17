import type { ReactNode } from "react";

export type SelectOption<Value> = { value: Value; disabled?: boolean } & (
  | { label: string; textValue?: string }
  | { label: ReactNode; textValue: string }
);
// What a selected value shows: its option, or where reading its name stands. A loading name is
// retried when a Retry press started its read; a failed read offers Retry; a missing name came back
// absent from a successful read.
export type SelectedName<Value> =
  | { status: "known"; option: SelectOption<Value> }
  | { status: "loading"; isRetried: boolean }
  | { status: "failed" | "missing" };
