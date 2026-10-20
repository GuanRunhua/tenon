// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createRef, StrictMode, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { TenonOverlayInteractionContext } from "#/components/tenon/tenon-overlay-form/hooks/use-tenon-overlay-interaction.ts";
import type { TenonOverlayInteraction } from "#/components/tenon/tenon-overlay-form/types/tenon-overlay-form.types.ts";
import type { SliderValue } from "#/components/tenon/tenon-slider/types/tenon-slider.types.ts";
import { TenonStepsForm } from "#/components/tenon/tenon-steps-form/tenon-steps-form.tsx";
import type { TenonStepsFormHandle } from "#/components/tenon/tenon-steps-form/tenon-steps-form.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import {
  TENON_FORM_IDLE_STEP,
  TenonFormStepContext,
  useTenonFormScope,
} from "../../hooks/use-tenon-form-scope.ts";
import type { TenonFormScope } from "../../hooks/use-tenon-form-scope.ts";
import { useTenonForm } from "../../hooks/use-tenon-form.ts";
import { TenonForm } from "../../tenon-form.tsx";

type Model = { amount: number; budget: [number, number]; other: number };
const DEFAULTS: Model = { amount: 40, budget: [30, 70], other: 20 };
const changed = vi.fn<(value: SliderValue) => void>();
const completed = vi.fn<(value: SliderValue) => void>();
const blurred = vi.fn<() => void>();
const submitted = vi.fn<(value: Model) => void>();
const saved = vi.fn<() => unknown>();
let root: ReturnType<typeof createRoot> | undefined;
let scope: TenonFormScope;
let actions: {
  read: () => Model;
  setAmount: (value: number) => void;
  setBudget: (value: [number, number]) => void;
  reset: () => void;
  submit: () => Promise<void>;
  meta: () => { isTouched: boolean; isDirty: boolean; errors: unknown[] } | undefined;
  block: (value: boolean) => void;
};
const stepRef = createRef<TenonStepsFormHandle>();
let stepValidation: Promise<undefined> | undefined;

// Expose only the existing semantic owner, not a Slider-specific reset or test seam.
function ScopePort({ store }: { store: object }) {
  const current = useTenonFormScope(store);
  useLayoutEffect(() => {
    scope = current;
  }, [current]);
  return null;
}

function Harness({
  range = false,
  readOnly = false,
  disabled = false,
  hidden = false,
  useOther = false,
  captureLock = false,
  active = true,
  min = 0,
  max = 100,
  step = 1,
  businessFailure,
  failure,
  mapBudget = false,
}: {
  range?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  useOther?: boolean;
  captureLock?: boolean;
  active?: boolean;
  min?: number;
  max?: number;
  step?: number;
  businessFailure?: string;
  failure?: Error;
  mapBudget?: boolean;
}) {
  const form = useTenonForm({
    defaultValues: DEFAULTS,
    errorFields: mapBudget ? { BAD_REQUEST: "budget" } : {},
    onSubmit: ({ value }) => {
      submitted(value);
      if (failure) {
        throw failure;
      }
    },
  });
  const { TenonFormSlider } = useTenonFormFields(form);
  const [isLocked, setIsLocked] = useState(false);
  const lock = useRef(false);
  useLayoutEffect(() => {
    lock.current = isLocked;
  }, [isLocked]);
  useLayoutEffect(() => {
    actions = {
      read: () => form.store.get().values,
      setAmount: (value) => form.setFieldValue("amount", value),
      setBudget: (value) => form.setFieldValue("budget", value),
      reset: () => form.reset(),
      submit: () => form.handleSubmit(),
      meta: () => {
        if (range) {
          return form.getFieldMeta("budget");
        }
        return form.getFieldMeta(useOther ? "other" : "amount");
      },
      block: setIsLocked,
    };
  }, [form, range, useOther]);
  const presentation = {
    label: "Value",
    description: "Choose a value",
    helperText: "Arrow keys adjust",
    hidden,
    min,
    max,
    step,
  };
  return (
    <TenonForm
      form={form}
      readOnly={readOnly}
      disabled={disabled}
      onKeyDownCapture={() => {
        if (captureLock) {
          lock.current = true;
          setIsLocked(true);
        }
      }}
    >
      <TenonFormStepContext.Provider
        value={{
          ...TENON_FORM_IDLE_STEP,
          isLocked,
          isActive: active,
          disablesWhenLocked: false,
          canInteract: () => active && !lock.current,
        }}
      >
        {range ? (
          <TenonFormSlider
            {...presentation}
            name="budget"
            range
            onValueCommitted={completed}
            listeners={{ onChange: ({ value }) => changed(value) }}
            validators={{
              onSubmit: () => businessFailure,
              onBlur: () => {
                blurred();
                return undefined;
              },
            }}
          />
        ) : (
          <TenonFormSlider
            {...presentation}
            name={useOther ? "other" : "amount"}
            onValueCommitted={completed}
            formatValue={(value) => `${value}%`}
            listeners={{ onChange: ({ value }) => changed(value) }}
            validators={{
              onSubmit: () => businessFailure,
              onBlur: () => {
                blurred();
                return undefined;
              },
            }}
          />
        )}
      </TenonFormStepContext.Provider>
      <ScopePort store={form.store} />
      <button type="reset">Reset</button>
      <button type="submit">Submit</button>
      <button type="button" id="outside">
        Outside
      </button>
    </TenonForm>
  );
}

// Real Steps keeps both bound controls mounted, including the initially inactive range panel.
function StepsHarness() {
  const form = useTenonForm({ defaultValues: DEFAULTS, onSubmit: ({ value }) => submitted(value) });
  const { TenonFormSlider } = useTenonFormFields(form);
  useLayoutEffect(() => {
    actions = {
      read: () => form.store.get().values,
      setAmount: (value) => form.setFieldValue("amount", value),
      setBudget: (value) => form.setFieldValue("budget", value),
      reset: () => form.reset(),
      submit: () => form.handleSubmit(),
      meta: () => form.getFieldMeta("amount"),
      block: () => {},
    };
  }, [form]);
  return (
    <TenonStepsForm
      form={form}
      ref={stepRef}
      steps={[
        {
          id: "amount",
          title: "Amount step",
          fields: ["amount"],
          render: () => (
            <TenonFormSlider
              name="amount"
              label="Amount"
              validators={{
                onSubmitAsync: async () => {
                  await stepValidation;
                  return undefined;
                },
              }}
            />
          ),
        },
        {
          id: "budget",
          title: "Budget step",
          fields: ["budget"],
          render: () => (
            <TenonFormSlider name="budget" label="Budget" range description="Range helper" />
          ),
        },
      ]}
    />
  );
}

// This is the same public opener context an application wrapper supplies to its overlay.
function Interaction({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const interaction = useMemo<TenonOverlayInteraction>(
    () => ({
      open,
      acceptClose: () => setOpen(false),
      exitComplete: () => {},
      isRetired: () => false,
    }),
    [open],
  );
  return (
    <TenonOverlayInteractionContext.Provider value={interaction}>
      {children}
    </TenonOverlayInteractionContext.Provider>
  );
}

function OverlayHarness() {
  const form = useTenonDialogForm({ defaultValues: DEFAULTS, onSubmit: () => saved() });
  const { TenonFormSlider } = useTenonFormFields(form);
  useLayoutEffect(() => {
    actions = {
      read: () => form.store.get().values,
      setAmount: (value) => form.setFieldValue("amount", value),
      setBudget: (value) => form.setFieldValue("budget", value),
      reset: () => form.reset(),
      submit: () => form.handleSubmit(),
      meta: () => form.getFieldMeta("budget"),
      block: () => {},
    };
  }, [form]);
  return (
    <TenonDialogForm form={form} title="Edit slider" showReset>
      <TenonFormSlider name="budget" label="Budget" range onValueCommitted={completed} />
    </TenonDialogForm>
  );
}

async function render(children: ReactNode) {
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  const i18n = createI18n();
  await act(async () => {
    root?.render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
      </QueryClientProvider>,
    );
  });
}
function input(index = 0) {
  const element = document.querySelectorAll('input[type="range"]')[index];
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Missing thumb ${index}`);
  }
  return element;
}
function control(index = 0) {
  const element = input(index).closest('[data-slot="slider-control"]');
  if (!(element instanceof HTMLElement)) {
    throw new Error("Missing control");
  }
  return element;
}
function button(name: string) {
  const element = [...document.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === name,
  );
  if (!element) {
    throw new Error(`Missing ${name}`);
  }
  return element;
}
async function click(name: string) {
  await act(async () => button(name).click());
}
async function key(name: string, index = 0) {
  await act(async () => {
    input(index).focus();
    input(index).dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
    );
  });
}
function geometry() {
  const element = control();
  Object.defineProperty(element, "getBoundingClientRect", {
    configurable: true,
    value: () => new DOMRect(0, 0, 100, 20),
  });
  Object.defineProperties(element, {
    setPointerCapture: { configurable: true, value: () => {} },
    hasPointerCapture: { configurable: true, value: () => false },
    releasePointerCapture: { configurable: true, value: () => {} },
  });
  for (const thumb of element.querySelectorAll<HTMLElement>('[data-slot="slider-thumb"]')) {
    Object.defineProperty(thumb, "getBoundingClientRect", {
      configurable: true,
      value: () => new DOMRect(Number(thumb.querySelector("input")?.value), 10, 0, 0),
    });
  }
}
async function pointer(type: string, value: number, target: EventTarget = control()) {
  await act(async () => {
    const event = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: value,
      clientY: 10,
      buttons: type === "pointerup" ? 0 : 1,
      button: 0,
    });
    Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: "mouse" } });
    target.dispatchEvent(event);
  });
}
async function touch(type: string, value: number) {
  await act(async () => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "changedTouches", {
      value: [{ identifier: 1, clientX: value, clientY: 10 }],
    });
    control().dispatchEvent(event);
  });
}
function steps() {
  if (!stepRef.current) {
    throw new Error("Missing Steps handle");
  }
  return stepRef.current;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
  changed.mockClear();
  completed.mockClear();
  blurred.mockClear();
  submitted.mockClear();
  saved.mockReset();
  stepValidation = undefined;
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("writes native scalar values, metadata/listeners and canonical submission", async () => {
  await render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
  expect(actions.meta()?.isTouched).toBe(false);
  await key("ArrowRight");
  expect(actions.read().amount).toBe(41);
  expect(changed.mock.calls).toStrictEqual([[41]]);
  expect(completed.mock.calls).toStrictEqual([[41]]);
  expect(actions.meta()?.isTouched).toBe(true);
  expect(actions.meta()?.isDirty).toBe(true);
  await act(async () => actions.submit());
  expect(submitted.mock.calls[0]?.[0]).toStrictEqual({ ...DEFAULTS, amount: 41 });
});
it("retains tuple identity/equality, endpoint names, both descriptions and one composite blur", async () => {
  await render(<Harness range />);
  expect(input().getAttribute("aria-label")).toBe("Lower value");
  expect(input(1).getAttribute("aria-label")).toBe("Upper value");
  expect(input().hasAttribute("aria-labelledby")).toBe(false);
  expect(input().getAttribute("aria-describedby")).toBe(input(1).getAttribute("aria-describedby"));
  expect(new Set([...document.querySelectorAll("[id]")].map((element) => element.id)).size).toBe(
    document.querySelectorAll("[id]").length,
  );
  await key("End");
  expect(actions.read().budget).toStrictEqual([70, 70]);
  await key("ArrowRight");
  await act(async () => input(1).focus());
  expect(blurred).not.toHaveBeenCalled();
  await key("ArrowRight", 1);
  expect(actions.read().budget).toStrictEqual([70, 71]);
  await act(async () => document.getElementById("outside")?.focus());
  expect(blurred).toHaveBeenCalledTimes(1);
  expect(completed.mock.calls).toStrictEqual([[[70, 70]], [[70, 71]]]);
});
it("completes a normal drag once, cancels without rollback and retires committed native replacement", async () => {
  await render(<Harness />);
  geometry();
  await pointer("pointerdown", 60);
  await pointer("pointermove", 70, document);
  await pointer("pointerup", 70);
  expect(completed.mock.calls).toStrictEqual([[70]]);
  await pointer("pointerdown", 80);
  await pointer("pointercancel", 80);
  await pointer("pointermove", 90, document);
  await pointer("pointerup", 90);
  expect(actions.read().amount).toBe(80);
  expect(completed).toHaveBeenCalledTimes(1);
  geometry();
  await pointer("pointerdown", 60);
  await act(async () => actions.setAmount(100));
  await pointer("pointermove", 70, document);
  await pointer("pointerup", 70);
  expect(actions.read().amount).toBe(100);
  expect(completed).toHaveBeenCalledTimes(1);
});
it("normal touch release completes once while cancellation preserves applied values without completion", async () => {
  await render(<Harness />);
  geometry();
  await touch("touchstart", 60);
  await touch("touchmove", 70);
  await touch("touchend", 70);
  expect(actions.read().amount).toBe(70);
  expect(completed.mock.calls).toStrictEqual([[70]]);
  await touch("touchstart", 80);
  await touch("touchcancel", 80);
  await touch("touchmove", 90);
  await touch("touchend", 90);
  expect(actions.read().amount).toBe(80);
  expect(completed.mock.calls).toStrictEqual([[70]]);
});
it("a no-op release cannot complete or prematurely finish the next drag", async () => {
  await render(<Harness />);
  geometry();
  await pointer("pointerdown", 40);
  await pointer("pointerup", 40);
  expect(completed).not.toHaveBeenCalled();
  await pointer("pointerdown", 60);
  expect(completed).not.toHaveBeenCalled();
  await pointer("pointerup", 60);
  expect(completed.mock.calls).toStrictEqual([[60]]);
});
it.each(["domain", "disabled"])("retires active work when %s changes", async (change) => {
  await render(<Harness />);
  geometry();
  await pointer("pointerdown", 60);
  await render(<Harness max={change === "domain" ? 200 : 100} disabled={change === "disabled"} />);
  await pointer("pointermove", 80, document);
  await pointer("pointerup", 80);
  expect(actions.read().amount).toBe(60);
  expect(completed).not.toHaveBeenCalled();
});
it("same-value semantic Reset retires the control and native reset retains its documented observable boundary", async () => {
  await render(<Harness />);
  geometry();
  const previous = input();
  await pointer("pointerdown", 40);
  await click("Reset");
  expect(input()).not.toBe(previous);
  await pointer("pointermove", 80, document);
  await pointer("pointerup", 80);
  expect(actions.read().amount).toBe(40);
  expect(completed).not.toHaveBeenCalled();
  geometry();
  await pointer("pointerdown", 60);
  await act(async () => actions.reset());
  await pointer("pointermove", 80, document);
  await pointer("pointerup", 80);
  expect(actions.read().amount).toBe(40);
  expect(completed).not.toHaveBeenCalled();
});
it("binding replacement prevents an old drag writing or completing into the new field", async () => {
  await render(<Harness />);
  geometry();
  await pointer("pointerdown", 60);
  await render(<Harness useOther />);
  await pointer("pointermove", 80, document);
  await pointer("pointerup", 80);
  expect(actions.read()).toStrictEqual({ ...DEFAULTS, amount: 60 });
  expect(completed).not.toHaveBeenCalled();
});
it("honours a same-event workflow capture lock before props render", async () => {
  await render(<Harness captureLock />);
  const previous = input();
  await key("ArrowRight");
  expect(actions.read().amount).toBe(40);
  expect(changed).not.toHaveBeenCalled();
  expect(completed).not.toHaveBeenCalled();
  expect(input()).toBe(previous);
  expect(document.activeElement).toBe(previous);
});
it("keeps held focus enabled, refuses native proposals and unlocks without a stale completion", async () => {
  await render(<Harness />);
  geometry();
  await pointer("pointerdown", 60);
  const previous = input();
  await act(async () => previous.focus());
  await act(async () => actions.block(true));
  expect(input()).toBe(previous);
  expect(input().disabled).toBe(false);
  expect(document.activeElement).toBe(previous);
  await pointer("pointermove", 80, document);
  await key("ArrowRight");
  await touch("touchstart", 80);
  await pointer("pointerup", 80);
  await act(async () => actions.block(false));
  expect(actions.read().amount).toBe(60);
  expect(completed).not.toHaveBeenCalled();
  geometry();
  await pointer("pointerdown", 70);
  await pointer("pointerup", 70);
  expect(completed.mock.calls).toStrictEqual([[70]]);
});
it("retains raw anomalies, refreshes intrinsic mode errors and never waives business validation", async () => {
  await render(<Harness />);
  await act(async () => actions.setAmount(120));
  await act(async () => actions.submit());
  expect(submitted).not.toHaveBeenCalled();
  expect(actions.meta()?.errors.length).toBeGreaterThan(0);
  await render(<Harness readOnly />);
  expect(document.querySelector(".tenon-form-read-only")?.textContent).toBe("120%");
  await act(async () => actions.submit());
  expect(submitted).toHaveBeenCalledOnce();
  submitted.mockClear();
  await render(<Harness readOnly businessFailure="Business failure" />);
  await act(async () => actions.submit());
  expect(submitted).not.toHaveBeenCalled();
  expect(actions.meta()?.errors).toContain("Business failure");
  expect(actions.read().amount).toBe(120);
});
it.each(["disabled", "hidden"])("keeps %s registration and intrinsic validation", async (mode) => {
  await render(<Harness disabled={mode === "disabled"} hidden={mode === "hidden"} />);
  await act(async () => actions.setAmount(120));
  await act(async () => actions.submit());
  expect(submitted).not.toHaveBeenCalled();
  expect(actions.meta()).toBeDefined();
  expect(actions.read().amount).toBe(120);
});
it("native submit and label click focus a real thumb described by helper/error", async () => {
  await render(<Harness businessFailure="Business failure" />);
  await click("Submit");
  await vi.waitFor(() => expect(input().getAttribute("aria-invalid")).toBe("true"));
  expect(document.activeElement).toBe(input());
  expect(input().getAttribute("aria-describedby")).toContain("helper");
  await act(async () => document.getElementById("outside")?.focus());
  await act(async () => document.querySelector<HTMLLabelElement>("label")?.click());
  expect(document.activeElement).toBe(input());
});
function endpointFailure() {
  return new TenonRemoteException({
    ...TENON_ERRORS.BAD_REQUEST,
    data: { issues: [{ path: ["budget", 1], code: "MIN_LENGTH", params: { min: 1 } }] },
  });
}
it("keeps an unmapped endpoint server issue at form level", async () => {
  await render(<Harness range failure={endpointFailure()} />);
  await click("Submit");
  await vi.waitFor(() => expect(scope.serverFeedback.get().formErrors).toHaveLength(1));
  expect(scope.serverFeedback.get().fields.has("budget")).toBe(false);
  expect(input().getAttribute("aria-invalid")).not.toBe("true");
});
it.each([0, 1])(
  "maps an endpoint issue to the field and retires it when endpoint %s is edited",
  async (endpoint) => {
    await render(<Harness range failure={endpointFailure()} mapBudget />);
    await click("Submit");
    await vi.waitFor(() => expect(scope.serverFeedback.get().fields.has("budget")).toBe(true));
    expect(document.activeElement).toBe(input());
    expect(input(1).getAttribute("aria-invalid")).toBe("true");
    await key("ArrowRight", endpoint);
    expect(scope.serverFeedback.get().fields.has("budget")).toBe(false);
  },
);
it("Steps Next blocks an intrinsic anomaly and later activates the mounted range", async () => {
  await render(<StepsHarness />);
  await act(async () => actions.setAmount(120));
  await act(async () => expect(await steps().next()).toBe(false));
  expect(document.activeElement).toBe(input());
  await act(async () => actions.setAmount(40));
  await act(async () => expect(await steps().next()).toBe(true));
  expect(input(1).closest("[hidden]")).toBeNull();
  await key("ArrowRight", 1);
  expect(actions.read().budget).toStrictEqual([31, 70]);
});
it("keeps native thumb geometry ready across hidden workflow activation and held locks", async () => {
  await render(
    <div hidden inert>
      <Harness range active={false} />
    </div>,
  );
  const hiddenLower = input();
  const hiddenUpper = input(1);
  const hiddenRoot = hiddenLower.closest('[data-slot="slider"]');
  expect(hiddenLower.closest("[hidden]")).not.toBeNull();
  const thumb = hiddenLower.closest('[data-slot="slider-thumb"]');
  if (!(thumb instanceof HTMLElement)) {
    throw new Error("Missing native thumb");
  }
  expect(control().getBoundingClientRect().width).toBe(0);
  expect(thumb.style.visibility).not.toBe("hidden");
  expect(thumb.style.insetInlineStart).toBe("30%");
  await render(
    <div>
      <Harness range />
    </div>,
  );
  const activeLower = input();
  expect(activeLower).toBe(hiddenLower);
  expect(input(1)).toBe(hiddenUpper);
  expect(activeLower.closest('[data-slot="slider"]')).toBe(hiddenRoot);
  expect(activeLower.closest("[hidden],[inert]")).toBeNull();
  expect(hiddenLower.isConnected).toBe(true);
  expect(actions.read().budget).toStrictEqual([30, 70]);
  await key("ArrowRight");
  expect(actions.read().budget).toStrictEqual([31, 70]);
  expect(completed.mock.calls).toStrictEqual([[[31, 70]]]);
  await act(async () => actions.block(true));
  expect(input()).toBe(activeLower);
  expect(document.activeElement).toBe(activeLower);
  expect(activeLower.disabled).toBe(false);
  await key("ArrowRight");
  expect(actions.read().budget).toStrictEqual([31, 70]);
  await act(async () => actions.block(false));
  expect(input()).toBe(activeLower);
  expect(document.activeElement).toBe(activeLower);
  await render(
    <div hidden inert>
      <Harness range active={false} />
    </div>,
  );
  await render(
    <div>
      <Harness range />
    </div>,
  );
  expect(input()).toBe(activeLower);
  expect(actions.read().budget).toStrictEqual([31, 70]);
});
it("Steps pending disables the current Slider and owned Reset retires an equal-value gesture", async () => {
  const gate = Promise.withResolvers<undefined>();
  stepValidation = gate.promise;
  await render(<StepsHarness />);
  let pending: Promise<boolean> | undefined;
  await act(async () => {
    pending = steps().next();
  });
  expect(input().disabled).toBe(true);
  await key("ArrowRight");
  expect(actions.read().amount).toBe(40);
  await act(async () => {
    gate.resolve(undefined);
    await pending;
  });
  await act(async () => steps().previous());
  geometry();
  const previous = input();
  await pointer("pointerdown", 40);
  await act(async () => expect(steps().reset()).toBe(true));
  expect(input()).not.toBe(previous);
  await pointer("pointermove", 80, document);
  await pointer("pointerup", 80);
  expect(actions.read().amount).toBe(40);
});
it("overlay pending shields touch focus and refuses pointer/key/change/active drag while keeping recovery writable", async () => {
  const save = Promise.withResolvers<false>();
  saved.mockReturnValue(save.promise);
  await render(
    <Interaction>
      <OverlayHarness />
    </Interaction>,
  );
  await vi.waitFor(() => expect(document.activeElement).toBe(input()));
  geometry();
  await pointer("pointerdown", 40);
  await act(async () => input().focus());
  const previous = input();
  expect(document.activeElement).toBe(previous);
  await click("Save");
  expect(button("Save").getAttribute("aria-busy")).toBe("true");
  expect(input().disabled).toBe(false);
  expect(input()).toBe(previous);
  expect(document.activeElement).toBe(previous);
  await touch("touchstart", 80);
  expect(document.activeElement).toBe(previous);
  await pointer("pointerdown", 80);
  await pointer("pointermove", 90, document);
  await key("ArrowRight");
  await act(async () => {
    const element = input();
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    if (!descriptor?.set) {
      throw new Error("Missing range setter");
    }
    descriptor.set.call(element, "90");
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await pointer("pointerup", 90);
  expect(actions.read().budget).toStrictEqual([40, 70]);
  expect(completed).not.toHaveBeenCalled();
  await act(async () => save.resolve(false));
  geometry();
  await pointer("pointerdown", 50);
  await pointer("pointerup", 50);
  expect(actions.read().budget).toStrictEqual([50, 70]);
  expect(completed.mock.calls).toStrictEqual([[[50, 70]]]);
});
it("overlay Reset reaches the same-value semantic registry", async () => {
  await render(
    <Interaction>
      <OverlayHarness />
    </Interaction>,
  );
  geometry();
  const previous = input();
  await pointer("pointerdown", 30);
  await click("Reset");
  expect(input()).not.toBe(previous);
  await pointer("pointermove", 50, document);
  await pointer("pointerup", 50);
  expect(actions.read().budget).toStrictEqual([30, 70]);
  expect(completed).not.toHaveBeenCalled();
});
