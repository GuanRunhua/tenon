import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { SelectedName } from "#/components/tenon/tenon-select-overflow/types/tenon-select-overflow.types.ts";
import { getSelectValueKey } from "#/components/tenon/tenon-select-overflow/utils/select-value.util.ts";

import type {
  TenonFormSelectOption,
  TenonFormSelectSelectedOptions,
} from "../../../types/tenon-form-fields.types.ts";
import type { SelectKnownOptions } from "../types/tenon-form-select.types.ts";

type UseSelectedNamesOptions<Value> = {
  values: readonly Value[];
  // Metadata of the list the field shows now, which wins over every other source.
  findListOption: (value: Value) => TenonFormSelectOption<Value> | undefined;
  knownOptions: SelectKnownOptions<Value>;
  selectedOptions: TenonFormSelectSelectedOptions<Value> | undefined;
};

// Names the selected values from the current list, remembered options and the known array, then
// asks the resolver for only the values still missing, at once and without waiting for a list
// page. A reply for an older set of missing values is ignored, and no outcome changes the model.
export function useSelectedNames<Value>({
  values,
  findListOption,
  knownOptions,
  selectedOptions,
}: UseSelectedNamesOptions<Value>) {
  const resolver = typeof selectedOptions === "function" ? selectedOptions : undefined;
  const seed = new Map(
    typeof selectedOptions === "function"
      ? []
      : (selectedOptions ?? []).map((option) => [option.value, option] as const),
  );
  const [outcomes, setOutcomes] = useState<ReadonlyMap<Value, "failed" | "missing">>(
    () => new Map(),
  );
  // The values the last Retry read again, whose outcome the field announces.
  const [retriedValues, setRetriedValues] = useState<readonly Value[]>([]);
  const requestedKey = useRef("");
  const generation = useRef(0);
  function findOption(value: Value) {
    return findListOption(value) ?? knownOptions.get(value) ?? seed.get(value);
  }
  const missing = resolver
    ? values.filter((value) => findOption(value) === undefined && !outcomes.has(value))
    : [];
  const missingKey = missing.map(getSelectValueKey).join("\n");
  // Reads the current missing values whenever their set changes; a request already in flight for
  // the same set is kept.
  const requestNames = useEffectEvent((key: string) => {
    if (key === requestedKey.current) {
      return;
    }
    requestedKey.current = key;
    generation.current += 1;
    const requestGeneration = generation.current;
    if (!resolver || missing.length === 0) {
      return;
    }
    void (async () => {
      try {
        const found = new Map((await resolver(missing)).map((option) => [option.value, option]));
        if (requestGeneration !== generation.current) {
          return;
        }
        for (const [value, option] of found) {
          if (!knownOptions.has(value)) {
            knownOptions.set(value, option);
          }
        }
        setOutcomes((previous) => {
          const next = new Map(previous);
          for (const value of missing) {
            if (!found.has(value)) {
              next.set(value, "missing");
            }
          }
          return next;
        });
      } catch {
        // The failure stays visible as unavailable names with one Retry beside the control.
        if (requestGeneration !== generation.current) {
          return;
        }
        setOutcomes((previous) => {
          const next = new Map(previous);
          for (const value of missing) {
            next.set(value, "failed");
          }
          return next;
        });
      }
    })();
  });
  useEffect(() => requestNames(missingKey), [missingKey]);
  // A value's name: its option, its read's outcome, or loading while the resolver reads it, marked
  // retried when the last Retry asked for it again.
  function getName(value: Value): SelectedName<Value> {
    const option = findOption(value);
    if (option) {
      return { status: "known", option };
    }
    const outcome = outcomes.get(value);
    if (outcome) {
      return { status: outcome };
    }
    return resolver
      ? { status: "loading", isRetried: retriedValues.includes(value) }
      : { status: "missing" };
  }
  const failedValues = values.filter((value) => getName(value).status === "failed");
  return {
    getName,
    hasFailedNames: failedValues.length > 0,
    // The selected values the field's live region reports: those whose read failed, and those the
    // last Retry read again, once named or still unavailable. Names that load at first stay silent.
    announcedValues: values.filter(
      (value) => failedValues.includes(value) || retriedValues.includes(value),
    ),
    // Retry reads only the selected values whose last read failed.
    retryFailedNames: () => {
      setRetriedValues(failedValues);
      setOutcomes((previous) => {
        const next = new Map(previous);
        for (const value of failedValues) {
          next.delete(value);
        }
        return next;
      });
    },
  };
}
