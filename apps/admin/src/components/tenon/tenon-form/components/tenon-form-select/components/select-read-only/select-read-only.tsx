import { useCallback, useRef, useState } from "react";

import { SelectName } from "#/components/tenon/tenon-select-overflow/components/select-name/select-name.tsx";
import { TenonSelectOverflow } from "#/components/tenon/tenon-select-overflow/tenon-select-overflow.tsx";
import { getSelectValueKey } from "#/components/tenon/tenon-select-overflow/utils/select-value.util.ts";

import { useTenonFormConfig } from "../../../../hooks/use-tenon-form-config.ts";
import { useTenonFormInteraction } from "../../../../hooks/use-tenon-form-scope.ts";
import type {
  TenonFormSelectOption,
  TenonFormSelectSelectedOptions,
} from "../../../../types/tenon-form-fields.types.ts";
import { TenonFormValueSymbol } from "../../../tenon-form-value-symbol/tenon-form-value-symbol.tsx";
import { useSelectedNames } from "../../hooks/use-selected-names.ts";
import type { SelectKnownOptions, SelectMode } from "../../types/tenon-form-select.types.ts";
import { SelectNameRetry } from "../select-name-retry/select-name-retry.tsx";
import { SelectNameStatus } from "../select-name-status/select-name-status.tsx";

type SelectReadOnlyProps<Value> = {
  values: readonly Value[];
  mode: SelectMode<Value>;
  options: readonly TenonFormSelectOption<Value>[] | undefined;
  knownOptions: SelectKnownOptions<Value>;
  selectedOptions: TenonFormSelectSelectedOptions<Value> | undefined;
};

// The default read-only display: a single label, or tags in the editable layout whose "+n" lists
// the rest for inspection, with the shared muted dash for no value. Names resolve as in the
// editable control, and a failed read keeps its Retry and announcements here. A disabled field
// cannot open "+n".
export function SelectReadOnly<Value>({
  values,
  mode,
  options,
  knownOptions,
  selectedOptions,
}: SelectReadOnlyProps<Value>) {
  const { disabled: declaredDisabled } = useTenonFormConfig();
  const interaction = useTenonFormInteraction();
  const disabled =
    declaredDisabled ||
    !interaction.isActive ||
    (interaction.isLocked && interaction.disablesWhenLocked);
  const optionsByValue = new Map(options?.map((option) => [option.value, option] as const));
  const names = useSelectedNames({
    values,
    findListOption: (value) => optionsByValue.get(value),
    knownOptions,
    selectedOptions,
  });
  // The display sits in the field's value group, which the field label names; "+n" takes that
  // label into its own name once the display mounts.
  const [labelId, setLabelId] = useState<string>();
  const groupRef = useRef<HTMLElement | null>(null);
  const displayRef = useCallback((display: HTMLSpanElement | null) => {
    const group = display?.closest('[role="group"]');
    if (group instanceof HTMLElement) {
      groupRef.current = group;
      setLabelId(group.getAttribute("aria-labelledby") ?? undefined);
    }
  }, []);
  const [firstValue] = values;
  if (firstValue === undefined) {
    return <TenonFormValueSymbol type="empty" />;
  }
  // Retry leaves once pressed, so focus moves to the value group, the one element the field label
  // names, which takes focus from here only and stays outside the Tab order; the polite name status
  // then announces the result.
  function retryNames() {
    names.retryFailedNames();
    const group = groupRef.current;
    if (group) {
      group.tabIndex = -1;
      group.focus();
    }
  }
  // The control-height Retry overlaps the read-only padding, so the row keeps its height.
  const retry = names.hasFailedNames && (
    <SelectNameRetry
      onRetry={retryNames}
      className="my-[calc((var(--form-read-only-line)_-_var(--form-control-height))/2)]"
    />
  );
  const status = <SelectNameStatus values={names.announcedValues} getName={names.getName} />;
  if (!mode.isMultiple) {
    return (
      <span ref={displayRef} className="flex min-w-0 flex-wrap items-center gap-2">
        <SelectName value={firstValue} name={names.getName(firstValue)} />
        {retry}
        {status}
      </span>
    );
  }
  const folded = values.slice(mode.maxTagCount);
  return (
    <span ref={displayRef} className="flex min-w-0 flex-wrap items-center gap-1">
      {values.slice(0, mode.maxTagCount).map((value) => (
        <span
          key={getSelectValueKey(value)}
          className="flex h-[calc(--spacing(5.25))] max-w-full min-w-0 items-center rounded-sm bg-muted px-1.5 text-xs font-medium"
        >
          <SelectName value={value} name={names.getName(value)} />
        </span>
      ))}
      {folded.length > 0 && (
        <TenonSelectOverflow
          values={folded}
          getName={names.getName}
          isDisabled={disabled}
          labelId={labelId}
        />
      )}
      {retry && <span className="ms-1 pointer-coarse:ms-2">{retry}</span>}
      {status}
    </span>
  );
}
