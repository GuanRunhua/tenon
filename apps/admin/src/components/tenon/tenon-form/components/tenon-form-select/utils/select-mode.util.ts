import { SELECT_DEFAULT_MAX_TAG_COUNT } from "#/components/tenon/tenon-select-overflow/constants/tenon-select-overflow.constants.ts";

import type {
  MultipleSelectModeProps,
  SingleSelectModeProps,
} from "../../../types/tenon-form-fields.types.ts";
import type { SelectMode } from "../types/tenon-form-select.types.ts";

// Counts are configuration: a nonnegative safe integer, never rounded or clamped.
function assertSelectCount(name: string, count: number) {
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError(`${name} must be a non-negative safe integer`);
  }
}

// Turns the member's mode props into its control's mode, applying the default tag count.
export function resolveSelectMode<Value>(
  props: SingleSelectModeProps<Value, boolean> | MultipleSelectModeProps<Value>,
): SelectMode<Value> {
  if (props.multiple === true) {
    const maxTagCount = props.maxTagCount ?? SELECT_DEFAULT_MAX_TAG_COUNT;
    assertSelectCount("maxTagCount", maxTagCount);
    if (props.maxSelectedCount !== undefined) {
      assertSelectCount("maxSelectedCount", props.maxSelectedCount);
    }
    return {
      isMultiple: true,
      isClearable: props.allowClear ?? false,
      maxTagCount,
      maxSelectedCount: props.maxSelectedCount,
      slot: props.slotProps?.control,
    };
  }
  return {
    isMultiple: false,
    isClearable: props.allowClear ?? false,
    slot: props.slotProps?.control,
  };
}
