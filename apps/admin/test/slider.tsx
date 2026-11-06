import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { vi } from "vite-plus/test";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";

import { TenonSlider } from "#/components/tenon/tenon-slider/tenon-slider.tsx";
import type {
  SliderValue,
  TenonSliderOptions,
} from "#/components/tenon/tenon-slider/types/tenon-slider.types.ts";

// The shared harness of the split TenonSlider tests: an ordinary controlled parent, without a
// Form, that owns the only canonical value, including its choice to refuse an update. Pointer,
// touch and keyboard input come from `#test/slider-form.tsx`, whose helpers act on any Slider.

export const changed = vi.fn<(value: SliderValue) => void>();
export const committed = vi.fn<(value: SliderValue) => void>();
export const blurred = vi.fn<() => void>();
type Actions = {
  replace: (value: SliderValue) => void;
  echo: () => void;
  value: () => SliderValue;
  block: (value: boolean) => void;
};
const state: { actions: Actions | undefined; screen: RenderResult | undefined } = {
  actions: undefined,
  screen: undefined,
};
export function actions() {
  if (!state.actions) {
    throw new Error("Consumer not mounted");
  }
  return state.actions;
}

export function Consumer({
  initial = 40,
  acceptance = "accept",
  disabled = false,
  captureLock = false,
  captureValue,
  captureValueOn = "keydown",
  bubbleValue,
  ...options
}: TenonSliderOptions & {
  initial?: SliderValue;
  acceptance?: "accept" | "reject" | "defer";
  disabled?: boolean;
  captureLock?: boolean;
  captureValue?: number;
  bubbleValue?: number;
  captureValueOn?: "keydown" | "input" | "pointermove";
}) {
  const [value, setValue] = useState(initial);
  const [blocked, setBlocked] = useState(false);
  const [proposal, setProposal] = useState<SliderValue | undefined>();
  const lock = useRef(false);
  useLayoutEffect(() => {
    lock.current = blocked;
  }, [blocked]);
  useLayoutEffect(() => {
    state.actions = {
      replace: setValue,
      echo: () => {
        if (proposal !== undefined) {
          setValue(proposal);
        }
      },
      value: () => value,
      block: setBlocked,
    };
  }, [blocked, proposal, value]);
  function change(next: SliderValue) {
    changed(next);
    if (lock.current || acceptance === "reject") {
      return;
    }
    if (acceptance === "defer") {
      setProposal(next);
    } else {
      setValue(next);
    }
  }
  const shared = {
    ...options,
    disabled,
    isInteractionBlocked: blocked,
    "aria-describedby": "helper",
    onBlur: blurred,
  };
  return (
    <div
      role="presentation"
      onKeyDown={() => {
        if (bubbleValue !== undefined) {
          setValue(bubbleValue);
        }
      }}
      onKeyDownCapture={() => {
        if (captureValue !== undefined && captureValueOn === "keydown") {
          setValue(captureValue);
        }
        if (captureLock) {
          lock.current = true;
          setBlocked(true);
        }
      }}
      onInputCapture={() => {
        if (captureValue !== undefined && captureValueOn === "input") {
          setValue(captureValue);
        }
      }}
      onPointerMoveCapture={() => {
        if (captureValue !== undefined && captureValueOn === "pointermove") {
          setValue(captureValue);
        }
      }}
    >
      {typeof value === "number" ? (
        <TenonSlider
          {...shared}
          id="amount"
          aria-label="Amount"
          value={value}
          onValueChange={change}
          onValueCommitted={committed}
        />
      ) : (
        <TenonSlider
          {...shared}
          id="budget"
          aria-label="Budget"
          range
          value={value}
          thumbLabels={["Minimum budget", "Maximum budget"]}
          onValueChange={change}
          onValueCommitted={committed}
        />
      )}
      <p id="helper">Use arrows to adjust</p>
      <button type="button" id="outside">
        Outside
      </button>
    </div>
  );
}

export function resetConsumer() {
  changed.mockClear();
  committed.mockClear();
  blurred.mockClear();
  state.actions = undefined;
  state.screen = undefined;
}
// Mount the exported component without a Form, provider or dependency mock, then rerender the
// same root.
export async function mount(element: ReactNode) {
  if (state.screen) {
    await state.screen.rerender(element);
    return;
  }
  state.screen = await render(element);
}
// The value readout: the reserved widest text, then the current value.
export function readout() {
  const element = document.querySelector("output");
  if (!element) {
    throw new Error("Missing readout");
  }
  return element;
}
// An assistive technology sets the native range value; Chromium's input API has no such action,
// so the value write and its native `input`/`change` events are dispatched.
export function setNativeValue(element: HTMLInputElement, value: string, events = ["input"]) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  if (!descriptor?.set) {
    throw new Error("Missing native range value setter");
  }
  descriptor.set.call(element, value);
  for (const type of events) {
    element.dispatchEvent(new Event(type, { bubbles: true }));
  }
}
