import type { DeepValue } from "@tanstack/react-form";
import { useCallback, useState } from "react";

import { TenonTreeSelect } from "#/components/tenon/tenon-tree-select/tenon-tree-select.tsx";
import type { TenonTreeSelectOptions } from "#/components/tenon/tenon-tree-select/types/tenon-tree-select.types.ts";
import type { TreeCheckedStrategy } from "#/components/tenon/tenon-tree/types/tenon-tree.types.ts";

import { useTenonFormConfig } from "../../hooks/use-tenon-form-config.ts";
import { useTenonFormInteraction } from "../../hooks/use-tenon-form-scope.ts";
import type { TenonFormFieldBinding } from "../../types/tenon-form-fields.types.ts";
import type { TreeSelectFieldName } from "../../types/tenon-form-tree-select.types.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";
import { TenonFormValueSymbol } from "../tenon-form-value-symbol/tenon-form-value-symbol.tsx";

// The member's selection props resolved for its control.
export type TreeSelectSelection =
  | { isMultiple: false; isClearable: boolean; leafOnly: boolean | undefined }
  | {
      isMultiple: true;
      isClearable: boolean;
      checkStrictly: boolean | undefined;
      checkedStrategy: TreeCheckedStrategy | undefined;
    };

const NO_KEYS: readonly string[] = [];

// The keys a field value holds: a multiple field's strings, kept as given when it holds only
// strings, or a single field's string. Anything else, such as a declared undefined, holds none.
function readKeys(value: unknown, isMultiple: boolean): readonly string[] {
  if (isMultiple) {
    if (!Array.isArray(value)) {
      return NO_KEYS;
    }
    return value.every((item) => typeof item === "string")
      ? value
      : value.filter((item) => typeof item === "string");
  }
  return typeof value === "string" ? [value] : NO_KEYS;
}

// A TreeSelect name's leaf takes every string or an ordinary string array, so a string, a string
// array, or null where a clearable single model declares it, fits the generic leaf type.
function isTreeSelectFieldValue<Model, Name extends TreeSelectFieldName<Model>>(
  value: unknown,
  selection: TreeSelectSelection,
): value is DeepValue<Model, Name> {
  if (selection.isMultiple) {
    return Array.isArray(value) && value.every((item) => typeof item === "string");
  }
  return typeof value === "string" || (value === null && selection.isClearable);
}

// Binds one field to TenonTreeSelect, whose trigger takes the field's id and associations, so
// the label names it and a failed submit focuses it. Focus leaving the field and its popup marks
// the field touched.
export function TenonFormTreeSelect<
  Model,
  Name extends TreeSelectFieldName<Model>,
  TNode extends object,
>({
  field,
  controlProps,
  options,
  selection,
}: {
  field: TenonFormFieldBinding<Model, Name>;
  controlProps: TenonControlAssociations;
  options: TenonTreeSelectOptions<TNode>;
  selection: TreeSelectSelection;
}) {
  const interaction = useTenonFormInteraction();
  // An inactive or locked step closes this picker's popup; its expansion and loaded branches stay.
  const [isOpen, setIsOpen] = useState(false);
  if ((!interaction.isActive || interaction.isLocked) && isOpen) {
    setIsOpen(false);
  }
  const keys = readKeys(field.state.value, selection.isMultiple);
  function write(next: unknown) {
    if (!interaction.canInteract()) {
      return;
    }
    if (isTreeSelectFieldValue<Model, Name>(next, selection)) {
      field.handleChange(next);
    }
  }
  const fieldProps = {
    ...options,
    allowClear: selection.isClearable,
    disabled: controlProps.disabled || !interaction.isActive,
    id: controlProps.id,
    "aria-labelledby": controlProps["aria-labelledby"],
    "aria-describedby": controlProps["aria-describedby"],
    "aria-invalid": controlProps["aria-invalid"],
    onBlur: () => field.handleBlur(),
    open: isOpen,
    // A late open request from a retired step is refused by the live guard.
    onOpenChange: (next: boolean) => {
      if (!next || interaction.canInteract()) {
        setIsOpen(next);
      }
    },
  };
  if (selection.isMultiple) {
    return (
      <TenonTreeSelect
        {...fieldProps}
        multiple
        checkStrictly={selection.checkStrictly}
        checkedStrategy={selection.checkedStrategy}
        value={keys}
        onValueChange={write}
      />
    );
  }
  return (
    <TenonTreeSelect
      {...fieldProps}
      leafOnly={selection.leafOnly}
      value={keys[0] ?? null}
      onValueChange={write}
    />
  );
}

// Read-only display takes no change.
function ignoreChange() {
  return undefined;
}

// The default read-only display: the path or name as `display` asks, or tags whose "+n" lists the
// rest for inspection, with the shared muted dash for no value. It sits in the field's value
// group, whose label leads the "+n" name once the display mounts; a disabled field cannot open
// "+n".
export function TreeSelectReadOnly<TNode extends object>({
  value,
  options,
  isMultiple,
}: {
  value: unknown;
  options: TenonTreeSelectOptions<TNode>;
  isMultiple: boolean;
}) {
  const { disabled: declaredDisabled } = useTenonFormConfig();
  const interaction = useTenonFormInteraction();
  const disabled =
    declaredDisabled ||
    !interaction.isActive ||
    (interaction.isLocked && interaction.disablesWhenLocked);
  const [labelId, setLabelId] = useState<string>();
  const displayRef = useCallback((display: HTMLSpanElement | null) => {
    const group = display?.closest('[role="group"]');
    if (group) {
      setLabelId(group.getAttribute("aria-labelledby") ?? undefined);
    }
  }, []);
  const keys = readKeys(value, isMultiple);
  const [firstKey] = keys;
  if (firstKey === undefined) {
    return <TenonFormValueSymbol type="empty" />;
  }
  return (
    <span ref={displayRef} className="flex min-w-0">
      {isMultiple ? (
        <TenonTreeSelect
          {...options}
          readOnly
          disabled={disabled}
          aria-labelledby={labelId}
          multiple
          value={keys}
          onValueChange={ignoreChange}
        />
      ) : (
        <TenonTreeSelect {...options} readOnly value={firstKey} onValueChange={ignoreChange} />
      )}
    </span>
  );
}
