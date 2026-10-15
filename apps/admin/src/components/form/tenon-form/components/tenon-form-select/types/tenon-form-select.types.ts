import type {
  SelectControlSlot,
  TenonFormSelectOption,
} from "../../../types/tenon-form-fields.types.ts";
import type { SELECT_RETRY_ROW } from "../constants/tenon-form-select.constants.ts";

// What a selected value shows: its option, or where reading its name stands. A loading name is
// retried when a Retry press started its read; a failed read offers Retry; a missing name came back
// absent from a successful read.
export type SelectedName<Value> =
  | { status: "known"; option: TenonFormSelectOption<Value> }
  | { status: "loading"; isRetried: boolean }
  | { status: "failed" | "missing" };

// Menu feedback. Above the rows: typing has not paused yet, the first page is in flight, a
// successful read or the static search matched nothing, or the first page failed. Below loaded
// rows: the next page is in flight or failed, the source repeated a page it already gave, or the
// list ended.
export type SelectListStatus =
  | "idle"
  | "waiting"
  | "loading"
  | "empty"
  | "error"
  | "loading-more"
  | "page-error"
  | "source-error"
  | "end";

// The options the menu shows, with the fields they add for `renderOption`, and its feedback.
// `search` is the trimmed search those rows answer, which their highlight marks: the typed search
// for static options, the settled one for a source. `retry` reads a failed page again and exists
// only while one waits for it; `isRetrying` marks the read a Retry press started while it runs.
// `loadNextPage` exists only while the loaded pages continue with none in flight, failed or
// repeated.
export type SelectList<Option> = {
  options: readonly Option[];
  search: string;
  status: SelectListStatus | null;
  hasSearch: boolean;
  retry: (() => void) | undefined;
  isRetrying: boolean;
  loadNextPage: (() => void) | undefined;
};

// The value the menu's Retry row carries in place of an option value.
export type SelectRetryRowValue = typeof SELECT_RETRY_ROW;

// The member's mode props resolved for its control, keeping the slot typed for one value or many.
export type SelectMode<Value> =
  | {
      isMultiple: false;
      isClearable: boolean;
      slot: SelectControlSlot<Value, false> | undefined;
    }
  | {
      isMultiple: true;
      isClearable: boolean;
      maxTagCount: number;
      maxSelectedCount: number | undefined;
      slot: SelectControlSlot<Value, true> | undefined;
    };

// Option records the member remembers for selected values across searches and read-only switches:
// names from earlier list pages and from the selected-name resolver.
export type SelectKnownOptions<Value> = Map<Value, TenonFormSelectOption<Value>>;
