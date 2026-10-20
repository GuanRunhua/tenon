// @vitest-environment jsdom
import { act, StrictMode, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { TenonSlider } from "./tenon-slider.tsx";
import type { SliderValue, TenonSliderOptions } from "./types/tenon-slider.types.ts";
import { isSliderValueInDomain, validateSliderDomain } from "./utils/slider-value.util.ts";

const changed = vi.fn<(value: SliderValue) => void>();
const committed = vi.fn<(value: SliderValue) => void>();
const blurred = vi.fn<() => void>();
let root: ReturnType<typeof createRoot> | undefined;
let actions: {
  replace: (value: SliderValue) => void;
  echo: () => void;
  value: () => SliderValue;
  block: (value: boolean) => void;
};

// This ordinary parent owns the only canonical value, including its choice to refuse an update.
function Consumer({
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
    actions = {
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

// Mount the exported component without a Form, provider or dependency mock.
async function render(element: ReactNode) {
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  await act(async () => {
    root?.render(element);
  });
}

function input(index = 0) {
  const element = document.querySelectorAll('input[type="range"]')[index];
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Missing thumb ${index}`);
  }
  return element;
}

function control() {
  const element = document.querySelector('[data-slot="slider-control"]');
  if (!(element instanceof HTMLElement)) {
    throw new Error("Missing Slider control");
  }
  return element;
}

async function key(name: string, index = 0) {
  await act(async () => {
    input(index).focus();
    input(index).dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
    );
  });
}

// jsdom supplies neither layout nor pointer capture; these fixtures supply only those capabilities.
function geometry() {
  Object.defineProperty(control(), "getBoundingClientRect", {
    configurable: true,
    value: () => new DOMRect(0, 0, 100, 20),
  });
  Object.defineProperties(control(), {
    setPointerCapture: { configurable: true, value: () => {} },
    hasPointerCapture: { configurable: true, value: () => false },
    releasePointerCapture: { configurable: true, value: () => {} },
  });
  for (const thumb of control().querySelectorAll<HTMLElement>('[data-slot="slider-thumb"]')) {
    Object.defineProperty(thumb, "getBoundingClientRect", {
      configurable: true,
      value: () => new DOMRect(Number(thumb.querySelector("input")?.value), 10, 0, 0),
    });
  }
}

async function pointer(
  type: string,
  x: number,
  target: EventTarget = control(),
  pointerType = "mouse",
) {
  await act(async () => {
    const event = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: 10,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
    });
    Object.defineProperties(event, {
      pointerId: { value: 1 },
      pointerType: { value: pointerType },
    });
    target.dispatchEvent(event);
  });
}

// Keep the duplicate native touch-start order seen in Chromium as a regression.
async function touch(type: string, x: number, target: EventTarget = control()) {
  await act(async () => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "changedTouches", {
      value: [{ identifier: 1, clientX: x, clientY: 10 }],
    });
    target.dispatchEvent(event);
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
  changed.mockClear();
  committed.mockClear();
  blurred.mockClear();
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("accepts scalar keyboard changes and completes each effective accepted key once", async () => {
  await render(
    <StrictMode>
      <Consumer />
    </StrictMode>,
  );
  expect(document.querySelectorAll('input[type="range"]')).toHaveLength(1);
  await key("ArrowRight");
  expect(actions.value()).toBe(41);
  expect(changed.mock.calls).toStrictEqual([[41]]);
  expect(committed.mock.calls).toStrictEqual([[41]]);
  await key("End");
  await key("ArrowRight");
  expect(committed.mock.calls).toStrictEqual([[41], [100]]);
});

it("leaves refused pointer and keyboard proposals unchanged with no completion", async () => {
  await render(<Consumer acceptance="reject" />);
  await key("ArrowRight");
  geometry();
  await pointer("pointerdown", 60);
  await pointer("pointerup", 60);
  expect(actions.value()).toBe(40);
  expect(changed.mock.calls).toStrictEqual([[41], [60]]);
  expect(committed).not.toHaveBeenCalled();
  expect(input().value).toBe("40");
  expect(document.querySelector("output")?.textContent).toBe("10040");
});

it.each(["reject", "noop"])(
  "a released %s press cannot complete the next drag before its release",
  async (first) => {
    await render(<Consumer acceptance={first === "reject" ? "reject" : "accept"} />);
    geometry();
    await pointer("pointerdown", first === "reject" ? 60 : 40);
    await pointer("pointerup", first === "reject" ? 60 : 40);
    await render(<Consumer />);
    geometry();
    await pointer("pointerdown", 60);
    expect(actions.value()).toBe(60);
    expect(committed).not.toHaveBeenCalled();
    await pointer("pointermove", 70, document);
    expect(committed).not.toHaveBeenCalled();
    await pointer("pointerup", 70);
    expect(committed.mock.calls).toStrictEqual([[70]]);
  },
);

it("treats a deferred prop echo as external and refuses obsolete echoes after interruption", async () => {
  await render(<Consumer acceptance="defer" />);
  await key("ArrowRight");
  expect(actions.value()).toBe(40);
  expect(committed).not.toHaveBeenCalled();
  await act(async () => actions.echo());
  expect(actions.value()).toBe(41);
  expect(committed).not.toHaveBeenCalled();
  geometry();
  await pointer("pointerdown", 60);
  await pointer("pointercancel", 60);
  await act(async () => actions.echo());
  expect(actions.value()).toBe(60);
  expect(committed).not.toHaveBeenCalled();
});

it("an external replacement matching a refused, released proposal emits no stale completion", async () => {
  await render(<Consumer acceptance="reject" />);
  geometry();
  await pointer("pointerdown", 60);
  await pointer("pointerup", 60);
  expect(committed).not.toHaveBeenCalled();
  await act(async () => actions.replace(60));
  expect(actions.value()).toBe(60);
  expect(committed).not.toHaveBeenCalled();
});

it("a capture-phase external replacement cannot be mistaken for an accepted key proposal", async () => {
  await render(<Consumer acceptance="reject" captureValue={100} />);
  await key("End");
  expect(actions.value()).toBe(100);
  expect(committed).not.toHaveBeenCalled();
});

it("refuses a native input-change when a capture handler commits an external value", async () => {
  await render(<Consumer acceptance="reject" captureValue={100} captureValueOn="input" />);
  await act(async () => {
    const element = input();
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    if (!descriptor?.set) {
      throw new Error("Missing range value setter");
    }
    descriptor.set.call(element, "100");
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(actions.value()).toBe(100);
  expect(committed).not.toHaveBeenCalled();
});

it("lets a queued continuous parent request follow React ordering before an accepted move", async () => {
  await render(<Consumer captureValue={100} captureValueOn="pointermove" />);
  geometry();
  await pointer("pointerdown", 60);
  expect(actions.value()).toBe(60);
  await pointer("pointermove", 80);
  // Only committed value props retire the gesture; queued100 precedes the accepted80 write.
  expect(actions.value()).toBe(80);
  expect(committed).not.toHaveBeenCalled();
  await pointer("pointerup", 80);
  expect(committed.mock.calls).toStrictEqual([[80]]);
});

it("retires an accepting drag after an external value100 prop has committed", async () => {
  await render(<Consumer />);
  geometry();
  await pointer("pointerdown", 60);
  expect(actions.value()).toBe(60);
  await act(async () => actions.replace(100));
  expect(input().value).toBe("100");
  await pointer("pointermove", 80, document);
  await pointer("pointerup", 80);
  expect(actions.value()).toBe(100);
  expect(committed).not.toHaveBeenCalled();
});

it("retains endpoint identity, equality, separate names and the composite blur boundary", async () => {
  await render(<Consumer initial={[30, 50]} />);
  expect(input().getAttribute("aria-label")).toBe("Minimum budget");
  expect(input(1).getAttribute("aria-label")).toBe("Maximum budget");
  expect(input(1).getAttribute("aria-describedby")).toBe("helper");
  await key("End");
  expect(actions.value()).toStrictEqual([50, 50]);
  await key("ArrowRight");
  expect(actions.value()).toStrictEqual([50, 50]);
  await act(async () => input(1).focus());
  expect(blurred).not.toHaveBeenCalled();
  await key("ArrowRight", 1);
  expect(actions.value()).toStrictEqual([50, 51]);
  expect(committed.mock.calls).toStrictEqual([[[50, 50]], [[50, 51]]]);
  await act(async () => document.getElementById("outside")?.focus());
  expect(blurred).toHaveBeenCalledTimes(1);
});

it("completes accepted mouse writes once and sends nothing for a no-op release", async () => {
  await render(<Consumer />);
  geometry();
  await pointer("pointerdown", 60);
  await pointer("pointermove", 70, document);
  await pointer("pointerup", 70);
  expect(actions.value()).toBe(70);
  expect(committed.mock.calls).toStrictEqual([[70]]);
  await pointer("pointerdown", 70);
  await pointer("pointerup", 70);
  expect(committed.mock.calls).toStrictEqual([[70]]);
});

it("bridges duplicate touch starts and deduplicates pointerup, lost capture and touchend", async () => {
  await render(<Consumer initial={[30, 70]} />);
  geometry();
  await pointer("pointerdown", 40, control(), "touch");
  await touch("touchstart", 40);
  await pointer("pointerup", 40, control(), "touch");
  await pointer("lostpointercapture", 40);
  await touch("touchend", 40);
  expect(actions.value()).toStrictEqual([40, 70]);
  expect(committed.mock.calls).toStrictEqual([[[40, 70]]]);
});

it.each(["pointercancel", "touchcancel", "lostpointercapture"])(
  "retires %s without rollback or stale writes",
  async (eventName) => {
    await render(<Consumer />);
    geometry();
    await pointer("pointerdown", 60);
    await pointer(eventName, 60);
    await pointer("pointermove", 80, document);
    await pointer("pointerup", 80);
    expect(actions.value()).toBe(60);
    expect(committed).not.toHaveBeenCalled();
  },
);

it("external replacement, domain changes and disabling retire an active gesture", async () => {
  await render(<Consumer />);
  geometry();
  await pointer("pointerdown", 60);
  await act(async () => actions.replace(20));
  await pointer("pointermove", 80, document);
  await pointer("pointerup", 80);
  expect(actions.value()).toBe(20);
  expect(committed).not.toHaveBeenCalled();
  geometry();
  await pointer("pointerdown", 60);
  await render(<Consumer max={200} />);
  await pointer("pointermove", 80, document);
  await pointer("pointerup", 80);
  expect(actions.value()).toBe(60);
  expect(committed).not.toHaveBeenCalled();
  geometry();
  await pointer("pointerdown", 40);
  await render(<Consumer max={200} disabled />);
  await pointer("pointerup", 80);
  expect(committed).not.toHaveBeenCalled();
});

it("a held lock preserves enabled focus, retires the old drag and unlocks on a new press", async () => {
  await render(<Consumer />);
  geometry();
  await pointer("pointerdown", 60);
  const focused = input();
  await act(async () => focused.focus());
  await act(async () => actions.block(true));
  expect(input()).toBe(focused);
  expect(input().disabled).toBe(false);
  expect(document.activeElement).toBe(focused);
  await pointer("pointermove", 80, document);
  await key("ArrowRight");
  await pointer("pointerup", 80);
  await act(async () => actions.block(false));
  await pointer("pointermove", 90, document);
  expect(actions.value()).toBe(60);
  expect(committed).not.toHaveBeenCalled();
  geometry();
  await pointer("pointerdown", 70);
  await pointer("pointerup", 70);
  expect(actions.value()).toBe(70);
  expect(committed.mock.calls).toStrictEqual([[70]]);
});

it("honours a caller's same-event capture refusal before blocked props render", async () => {
  await render(<Consumer captureLock />);
  const focused = input();
  await key("ArrowRight");
  expect(changed).not.toHaveBeenCalled();
  expect(actions.value()).toBe(40);
  expect(committed).not.toHaveBeenCalled();
  expect(input()).toBe(focused);
  expect(document.activeElement).toBe(focused);
});

it("accepts native range-input changes and refuses them while held or rejected", async () => {
  await render(<Consumer />);
  const changeInput = async (value: string) => {
    await act(async () => {
      const element = input();
      const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      if (!descriptor?.set) {
        throw new Error("Missing native range value setter");
      }
      descriptor.set.call(element, value);
      element.dispatchEvent(new Event("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };
  await changeInput("60");
  expect(actions.value()).toBe(60);
  expect(committed.mock.calls).toStrictEqual([[60]]);
  await act(async () => actions.block(true));
  await changeInput("80");
  expect(actions.value()).toBe(60);
  expect(committed).toHaveBeenCalledTimes(1);
  await act(async () => actions.block(false));
  await render(<Consumer acceptance="reject" />);
  await changeInput("90");
  expect(actions.value()).toBe(60);
  expect(input().value).toBe("60");
  expect(committed).toHaveBeenCalledTimes(1);
});

it("places associations on native focus targets and refreshes invalid state", async () => {
  await render(
    <TenonSlider
      range
      value={[30, 70]}
      onValueChange={() => {}}
      id="budget"
      thumbLabels={["Lower", "Upper"]}
      aria-invalid
      aria-describedby="helper"
    />,
  );
  expect(input().id).toBe("budget");
  expect(input(1).id).toBe("budget-1");
  expect(input().hasAttribute("data-option")).toBe(true);
  expect(input(1).getAttribute("aria-invalid")).toBe("true");
  expect(input(1).getAttribute("aria-describedby")).toBe("helper");
  await render(
    <TenonSlider
      range
      value={[30, 70]}
      onValueChange={() => {}}
      id="budget"
      aria-invalid={false}
    />,
  );
  expect(input(1).hasAttribute("aria-invalid")).toBe(false);
});

it("label/formatter rerenders preserve a gesture, while blur and unmount interrupt it", async () => {
  await render(<Consumer />);
  geometry();
  await pointer("pointerdown", 60);
  const thumb = input();
  await render(<Consumer formatValue={(part) => `${part}%`} />);
  expect(input()).toBe(thumb);
  await pointer("pointermove", 70, document);
  await pointer("pointerup", 70);
  expect(committed.mock.calls).toStrictEqual([[70]]);
  expect(document.querySelector("output")?.textContent).toContain("70%");
  geometry();
  await pointer("pointerdown", 80);
  await act(async () => window.dispatchEvent(new Event("blur")));
  await pointer("pointerup", 80);
  expect(committed).toHaveBeenCalledTimes(1);
  geometry();
  await pointer("pointerdown", 90);
  await render(null);
  await pointer("pointerup", 90, document);
  expect(committed).toHaveBeenCalledTimes(1);
});

it("uses native decimal and large steps, sparse marks and one exact formatter", async () => {
  await render(
    <Consumer
      initial={0.2}
      min={0.1}
      max={0.4}
      step={0.1}
      formatValue={(part) => `${part} units`}
      marks={[{ value: 0.2, label: "Typical" }]}
    />,
  );
  await key("ArrowRight");
  expect(actions.value()).toBe(0.3);
  expect(document.querySelector(".tenon-slider-marks")?.textContent).toBe("Typical");
  expect(document.querySelector(".tenon-slider-bubble")?.textContent).toBe("0.3 units");
  await render(<Consumer key="integer" initial={16} min={0} max={80} step={8} />);
  await key("PageUp");
  expect(actions.value()).toBe(80);
});

it("rejects invalid domains without normalizing historical canonical values", async () => {
  for (const domain of [
    [0, 10, 3],
    [0, Infinity, 1],
    [0, 1, 0],
    [1, 1, 1],
    [NaN, 100, 1],
  ]) {
    const [min, max, step] = domain;
    if (min === undefined || max === undefined || step === undefined) {
      throw new Error("Missing domain");
    }
    expect(() => validateSliderDomain(min, max, step)).toThrow("finite, aligned");
  }
  expect(isSliderValueInDomain([70, 30], 0, 100, 1)).toBe(false);
  expect(isSliderValueInDomain(0.3, 0.1, 0.4, 0.1)).toBe(true);
  await render(<Consumer initial={-10} />);
  expect(actions.value()).toBe(-10);
  expect(document.querySelector("output")?.textContent).toContain("-10");
  expect(changed).not.toHaveBeenCalled();
  expect(committed).not.toHaveBeenCalled();
});

it("rejects large fractional step counts while accepting ordinary decimal roundoff", () => {
  expect(() => validateSliderDomain(0, 200000000000000.5, 1)).toThrow("finite, aligned");
  expect(isSliderValueInDomain(200000000000000.5, 0, 400000000000000, 1)).toBe(false);
  expect(() => validateSliderDomain(0.1, 0.4, 0.1)).not.toThrow();
  expect(isSliderValueInDomain(0.3, 0.1, 0.4, 0.1)).toBe(true);
});

it("a bubble-phase external replacement matching a refused key proposal does not complete", async () => {
  await render(<Consumer acceptance="reject" bubbleValue={50} />);
  await key("PageUp");
  expect(actions.value()).toBe(50);
  expect(committed).not.toHaveBeenCalled();
});
