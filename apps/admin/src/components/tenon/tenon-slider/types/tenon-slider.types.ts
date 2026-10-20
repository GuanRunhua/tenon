import type { ReactNode } from "react";

export type SliderValue = number | readonly [number, number];

// Shared numeric presentation; marks label the domain without changing its selectable values.
export type TenonSliderOptions = {
  min?: number;
  max?: number;
  step?: number;
  marks?: readonly { value: number; label?: ReactNode }[];
  formatValue?: (value: number) => string;
};

type SliderAssociations = {
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  disabled?: boolean;
  // Refuse input and retire an active gesture while preserving enabled presentation and focus.
  isInteractionBlocked?: boolean;
  onBlur?: () => void;
};

type RemovedSliderProp =
  | "defaultValue"
  | "scale"
  | "stops"
  | "options"
  | "allowClear"
  | "orientation"
  | "size"
  | "minStepsBetweenValues"
  | "thumbCollisionBehavior";

export type TenonSliderSingleProps = {
  range?: false;
  value: number;
  onValueChange: (value: number) => void;
  onValueCommitted?: (value: number) => void;
  thumbLabels?: never;
};

export type TenonSliderRangeProps = {
  range: true;
  value: readonly [number, number];
  onValueChange: (value: [number, number]) => void;
  onValueCommitted?: (value: [number, number]) => void;
  thumbLabels?: readonly [string, string];
};

export type TenonSliderProps = TenonSliderOptions &
  SliderAssociations & { [Key in RemovedSliderProp]?: never } & (
    | TenonSliderSingleProps
    | TenonSliderRangeProps
  );
