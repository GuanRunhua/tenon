import type { DeepValue } from "@tanstack/react-form";

import type { CascaderFieldName } from "../../../types/tenon-form-cascader.types.ts";
import type { CascaderIndex } from "./cascader-core.util.ts";

// Typed current-tree leaves may be newly selected; anomalous native values may only be retained.
export function getCascaderOfferedValues(
  index: CascaderIndex,
  current: unknown,
): ReadonlySet<unknown> {
  const offered = new Set<unknown>(index.leaves.map((node) => node.value));
  if (Array.isArray(current)) {
    for (const value of current) {
      offered.add(value);
    }
  } else if (current !== null && current !== undefined) {
    offered.add(current);
  }
  return offered;
}

// Name/mode eligibility proves assignability; payload membership preserves exact native values.
export function isCascaderFieldValue<Model, Name extends CascaderFieldName<Model>>(
  value: unknown,
  {
    multiple,
    nullable,
    offeredValues,
  }: { multiple: boolean; nullable: boolean; offeredValues: ReadonlySet<unknown> },
): value is DeepValue<Model, Name> {
  function isOfferedPrimitive(item: unknown) {
    return (
      (typeof item === "string" || typeof item === "number" || typeof item === "boolean") &&
      offeredValues.has(item)
    );
  }
  if (multiple) {
    return Array.isArray(value) && value.every(isOfferedPrimitive);
  }
  if (value === null) {
    return nullable;
  }
  return isOfferedPrimitive(value);
}
