import type { SliderValue } from "../types/tenon-slider.types.ts";

// Ordinary decimal grids need tolerance for binary arithmetic, without accepting fractional steps.
function isAligned(value: number) {
  // Tolerance is in step units; growing relative error must never admit a fractional step.
  const tolerance = Math.min(Number.EPSILON * Math.max(1, Math.abs(value)) * 16, 1e-8);
  return Number.isFinite(value) && Math.abs(value - Math.round(value)) <= tolerance;
}

// Configuration is a programmer contract; an invalid grid must not silently alter the model.
export function validateSliderDomain(min: number, max: number, step: number): void {
  if (
    ![min, max, step].every(Number.isFinite) ||
    min >= max ||
    step <= 0 ||
    !isAligned((max - min) / step) ||
    !Number.isFinite(step * 10)
  ) {
    throw new Error("TenonSlider requires a finite, aligned min/max/step domain");
  }
}

// The Form adapter reuses the same intrinsic rule without normalizing historical values.
export function isSliderValueInDomain(
  value: SliderValue,
  min: number,
  max: number,
  step: number,
): boolean {
  const parts = typeof value === "number" ? [value] : value;
  return (
    parts.every(
      (part) =>
        Number.isFinite(part) && part >= min && part <= max && isAligned((part - min) / step),
    ) &&
    (typeof value === "number" || value[0] <= value[1])
  );
}

// Tuple allocation is an ordinary controlled echo, not an external replacement.
export function areSliderValuesEqual(left: SliderValue, right: SliderValue): boolean {
  return typeof left === "number"
    ? Object.is(left, right)
    : typeof right !== "number" && Object.is(left[0], right[0]) && Object.is(left[1], right[1]);
}

// Base UI emits a number for pointer input and a singleton array for scalar keyboard input.
export function parseSliderProposal(
  proposal: number | readonly number[],
  range: boolean,
): number | [number, number] | undefined {
  if (typeof proposal === "number") {
    return !range && Number.isFinite(proposal) ? proposal : undefined;
  }
  const [first, second] = proposal;
  if (first === undefined || !Number.isFinite(first)) {
    return undefined;
  }
  if (!range) {
    return proposal.length === 1 ? first : undefined;
  }
  return proposal.length === 2 && second !== undefined && Number.isFinite(second)
    ? [first, second]
    : undefined;
}

// Persistent, active and read-only output share one formatter without changing canonical values.
export function formatSliderValue(
  value: SliderValue,
  formatValue: (value: number) => string = String,
): string {
  return typeof value === "number"
    ? formatValue(value)
    : `${formatValue(value[0])} – ${formatValue(value[1])}`;
}
