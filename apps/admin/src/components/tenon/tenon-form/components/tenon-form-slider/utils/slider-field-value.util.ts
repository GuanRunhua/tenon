import type { DeepKeys, DeepValue } from "@tanstack/react-form";

import type { SliderValue } from "#/components/tenon/tenon-slider/types/tenon-slider.types.ts";

// Public name filters establish writability; runtime shape checks keep untyped proposals out.
export function isSliderFieldValue<Model, Name extends DeepKeys<Model>>(
  value: unknown,
  range: boolean,
): value is DeepValue<Model, Name> & SliderValue {
  return range
    ? Array.isArray(value) && value.length === 2 && value.every((part) => typeof part === "number")
    : typeof value === "number";
}
