import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRef, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import {
  TENON_FORM_IDLE_STEP,
  TenonFormStepContext,
  useTenonFormScope,
} from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import type { TenonFormScope } from "#/components/tenon/tenon-form/hooks/use-tenon-form-scope.ts";
import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import { TenonOverlayInteractionContext } from "#/components/tenon/tenon-overlay-form/hooks/use-tenon-overlay-interaction.ts";
import type { TenonOverlayInteraction } from "#/components/tenon/tenon-overlay-form/types/tenon-overlay-form.types.ts";
import type { SliderValue } from "#/components/tenon/tenon-slider/types/tenon-slider.types.ts";
import { TenonStepsForm } from "#/components/tenon/tenon-steps-form/tenon-steps-form.tsx";
import type { TenonStepsFormHandle } from "#/components/tenon/tenon-steps-form/tenon-steps-form.tsx";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

// The shared harness of the split TenonFormSlider tests: a bound Slider (scalar or range) under a
// workflow step lock, the same field inside real Steps and inside a dialog form, and real pointer,
// touch and keyboard input through Chromium.

export type Model = { amount: number; budget: [number, number]; other: number };
export const DEFAULTS: Model = { amount: 40, budget: [30, 70], other: 20 };
export const changed = vi.fn<(value: SliderValue) => void>();
export const completed = vi.fn<(value: SliderValue) => void>();
export const blurred = vi.fn<() => void>();
export const submitted = vi.fn<(value: Model) => void>();
export const saved = vi.fn<() => unknown>();
type Actions = {
  read: () => Model;
  setAmount: (value: number) => void;
  setBudget: (value: [number, number]) => void;
  reset: () => void;
  submit: () => Promise<void>;
  meta: () => { isTouched: boolean; isDirty: boolean; errors: unknown[] } | undefined;
  block: (value: boolean) => void;
};
// The mounted form's handles, its semantic scope and the pending Steps validation gate.
export const state: {
  actions: Actions | undefined;
  scope: TenonFormScope | undefined;
  stepValidation: Promise<undefined> | undefined;
  screen: RenderResult | undefined;
  overlayReset: (() => boolean) | undefined;
} = {
  actions: undefined,
  scope: undefined,
  stepValidation: undefined,
  screen: undefined,
  overlayReset: undefined,
};
export function actions() {
  if (!state.actions) {
    throw new Error("Harness not mounted");
  }
  return state.actions;
}
export const stepRef = createRef<TenonStepsFormHandle>();

// Expose only the existing semantic owner, not a Slider-specific reset or test seam.
function ScopePort({ store }: { store: object }) {
  const current = useTenonFormScope(store);
  useLayoutEffect(() => {
    state.scope = current;
  }, [current]);
  return null;
}

export function Harness({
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
    state.actions = {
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
export function StepsHarness() {
  const form = useTenonForm({ defaultValues: DEFAULTS, onSubmit: ({ value }) => submitted(value) });
  const { TenonFormSlider } = useTenonFormFields(form);
  useLayoutEffect(() => {
    state.actions = {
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
                  await state.stepValidation;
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
export function Interaction({ children }: { children: ReactNode }) {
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

// Expose the overlay's existing semantic Reset action, as ScopePort does for the form scope.
function OverlayResetPort({ reset }: { reset: () => boolean }) {
  useLayoutEffect(() => {
    state.overlayReset = reset;
  }, [reset]);
  return null;
}

export function OverlayHarness() {
  const form = useTenonDialogForm({ defaultValues: DEFAULTS, onSubmit: () => saved() });
  const { TenonFormSlider } = useTenonFormFields(form);
  useLayoutEffect(() => {
    state.actions = {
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
    <TenonDialogForm
      form={form}
      title="Edit slider"
      // The default footer, plus the overlay's own Reset action for a reset that leaves focus put.
      renderActions={({ reset, cancel, submit, resetAction }) => (
        <>
          <OverlayResetPort reset={resetAction} />
          {reset}
          {cancel}
          {submit}
        </>
      )}
    >
      <TenonFormSlider name="budget" label="Budget" range onValueCommitted={completed} />
    </TenonDialogForm>
  );
}

export function resetHarness() {
  changed.mockClear();
  completed.mockClear();
  blurred.mockClear();
  submitted.mockClear();
  saved.mockReset();
  state.actions = undefined;
  state.scope = undefined;
  state.stepValidation = undefined;
  state.screen = undefined;
  state.overlayReset = undefined;
}
// Mount with a fresh Query client and translation owner, then rerender the same root.
export async function mount(children: ReactNode) {
  if (state.screen) {
    await state.screen.rerender(children);
    return;
  }
  const i18n = createI18n();
  const queryClient = new QueryClient();
  state.screen = await render(children, {
    wrapper: ({ children: inner }) => (
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>{inner}</I18nextProvider>
      </QueryClientProvider>
    ),
  });
}

// The thumbs' native range inputs, in endpoint order; they carry the field's name and focus. A
// hidden workflow step keeps its thumbs, so hidden ones count.
export function input(index = 0) {
  const element = page.getByRole("slider", { includeHidden: true }).nth(index).query();
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`Missing thumb ${index}`);
  }
  return element;
}
export function control() {
  const element = input().closest('[data-slot="slider-control"]');
  if (!(element instanceof HTMLElement)) {
    throw new Error("Missing control");
  }
  return element;
}
// Whether the Slider shows the held state its styles read; a workflow lock or pending save sets it.
export function isBlocked() {
  return document.querySelector(".tenon-slider[data-interaction-blocked]") !== null;
}
export function button(name: string) {
  return page.getByRole("button", { name, exact: true });
}
// Focus a thumb by script (a press on it would start a drag), then press a real key.
export async function key(name: string, index = 0) {
  input(index).focus();
  await userEvent.keyboard(`{${name}}`);
}
// Top-level page coordinates of a value on the control's track, for CDP input. The test page runs
// in an iframe, possibly scaled.
function point(value: number, max = 100) {
  const frame = window.frameElement?.getBoundingClientRect();
  const scale = frame ? frame.width / window.innerWidth : 1;
  const box = control().getBoundingClientRect();
  const x = box.left + (box.width * value) / max;
  const y = box.top + box.height / 2;
  return { x: (frame?.left ?? 0) + x * scale, y: (frame?.top ?? 0) + y * scale };
}
// A real mouse press, move or release at a track value.
export async function mouse(type: "down" | "move" | "up", value: number, max = 100) {
  const types = { down: "mousePressed", move: "mouseMoved", up: "mouseReleased" } as const;
  await cdp().send("Input.dispatchMouseEvent", {
    type: types[type],
    ...point(value, max),
    button: "left",
    buttons: type === "up" ? 0 : 1,
    clickCount: 1,
  });
}
// The browser cancels the mouse pointer, as when it takes over the gesture. Chromium's input API
// has no mouse cancel, so this one environment event is dispatched; the CDP mouse id is 1.
export function cancelMouse() {
  control().dispatchEvent(
    new PointerEvent("pointercancel", { bubbles: true, pointerId: 1, pointerType: "mouse" }),
  );
}
// A real touch start, move, end or cancel at a track value.
export async function touch(type: "start" | "move" | "end" | "cancel", value: number) {
  const session = cdp();
  await session.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  const types = {
    start: "touchStart",
    move: "touchMove",
    end: "touchEnd",
    cancel: "touchCancel",
  } as const;
  const ended = type === "end" || type === "cancel";
  await session.send("Input.dispatchTouchEvent", {
    type: types[type],
    touchPoints: ended ? [] : [point(value)],
  });
}
export async function stopTouch() {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
}
export function steps() {
  if (!stepRef.current) {
    throw new Error("Missing Steps handle");
  }
  return stepRef.current;
}
