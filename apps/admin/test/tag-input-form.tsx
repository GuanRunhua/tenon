import { useForm } from "@tanstack/react-form";
import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import type { RenderResult } from "vitest-browser-react";
import { z } from "zod";

import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "#/components/tenon/tenon-form/tenon-form.tsx";
import type {
  TagCondition,
  TenonFormTagInputProps,
} from "#/components/tenon/tenon-form/types/tenon-form-tag.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";

// The shared harness of the split TenonFormTagInput tests: one Skills tag field on a real native
// form, the form handle a page keeps, and recorders for the keys and pastes the field handles.

export type Model = {
  tags: string[] | null | undefined;
  other: string[];
  readonlyTags: readonly string[];
};
export const DEFAULTS: Model = {
  tags: ["React", "TypeScript"],
  other: ["Other"],
  readonlyTags: ["Readonly"],
};
export type Props = {
  defaults?: Model;
  allow?: readonly TagCondition[];
  tone?: TenonFormTagInputProps["feedbackTone"];
  mode?: "editable" | "readOnly" | "disabled" | "hidden";
  name?: "tags" | "other" | "readonlyTags";
  allowClear?: boolean;
  asyncAlways?: boolean;
  sync?: (value: readonly string[] | null | undefined) => unknown;
  async?: () => Promise<unknown>;
  formAsync?: () => Promise<unknown>;
  schema?: boolean;
};
export const submissions: Model[] = [];
export const writes: unknown[] = [];
const i18n = createI18n();
// The fixture seeds the real ambient native instance; no injected control or store substitutes it.
function useHarnessForm(props: Props) {
  return useForm({
    defaultValues: props.defaults ?? DEFAULTS,
    validators: { onSubmitAsync: async () => await props.formAsync?.() },
    onSubmit: ({ value }) => {
      submissions.push(value);
    },
  });
}
export const harness: {
  current: ReturnType<typeof useHarnessForm> | undefined;
  escapes: number;
  screen: RenderResult | undefined;
} = { current: undefined, escapes: 0, screen: undefined };
// The live form handle, once the harness has mounted.
export function form() {
  if (!harness.current) {
    throw new Error("Harness not mounted");
  }
  return harness.current;
}
function Harness(props: Props) {
  const current = useHarnessForm(props);
  const { TenonFormTagInput } = useTenonFormFields(current);
  useEffect(() => {
    harness.current = current;
  }, [current]);
  return (
    <TenonForm
      form={current}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          harness.escapes += 1;
        }
      }}
    >
      <TenonFormTagInput
        name={props.name ?? "tags"}
        label="Skills"
        placeholder="Add a skill"
        description="Preserved description"
        helperText="Business helper"
        allowSubmitWith={props.allow}
        feedbackTone={props.tone}
        allowClear={props.allowClear}
        readOnly={props.mode === "readOnly"}
        disabled={props.mode === "disabled"}
        hidden={props.mode === "hidden"}
        asyncAlways={props.asyncAlways ?? true}
        listeners={{ onChange: ({ value }) => writes.push(value) }}
        validators={{
          onChange: props.schema ? z.array(z.email()).nullable().optional() : undefined,
          onSubmit: ({ value }) => props.sync?.(value),
          onSubmitAsync: props.async ? async () => await props.async?.() : undefined,
        }}
      />
      <button type="submit">Save</button>
      <button type="button">Outside</button>
    </TenonForm>
  );
}

// Keyboard and paste events, kept as objects so their final default state can be read after every
// handler, including ones that stop propagation, has run.
const events: Event[] = [];
function record(event: Event) {
  events.push(event);
}
export function resetHarness() {
  submissions.length = 0;
  writes.length = 0;
  harness.escapes = 0;
  harness.current = undefined;
  harness.screen = undefined;
  events.length = 0;
  window.addEventListener("keydown", record, { capture: true });
  window.addEventListener("paste", record, { capture: true });
}
export function stopRecording() {
  window.removeEventListener("keydown", record, { capture: true });
  window.removeEventListener("paste", record, { capture: true });
}

// Mount once per test, then rerender the same form with new props so its state carries over.
export async function mount(props: Props = {}) {
  const element = (
    <I18nextProvider i18n={i18n}>
      <Harness {...props} />
    </I18nextProvider>
  );
  if (harness.screen) {
    await harness.screen.rerender(element);
  } else {
    harness.screen = await render(element);
  }
}

export const input = page.getByRole("textbox", { name: "Skills" });
export const outside = page.getByRole("button", { name: "Outside", exact: true });
export function button(name: string) {
  return page.getByRole("button", { name, exact: true });
}
// The chips carry `data-anomaly` and `data-rejected`, which the field's styles read.
export function chips() {
  return [...document.querySelectorAll<HTMLElement>('[data-slot="tag-chip"]')];
}
// Replace the input's text in one edit, as a paste-free typed draft.
export async function type(value: string) {
  await userEvent.fill(input, value);
}
// Press one key where focus is; true when the field left its default to the browser.
export async function press(key: string) {
  events.length = 0;
  await userEvent.keyboard(`{${key}}`);
  const keydown = events.find((event) => event.type === "keydown");
  if (!keydown) {
    throw new Error(`No keydown for ${key}`);
  }
  return !keydown.defaultPrevented;
}
// Press a key the way an input method delivers it while composing: key code 229.
export async function pressComposing(key: string) {
  const session = cdp();
  const types: ("rawKeyDown" | "keyUp")[] = ["rawKeyDown", "keyUp"];
  for (const type of types) {
    await session.send("Input.dispatchKeyEvent", {
      type,
      key,
      code: key,
      windowsVirtualKeyCode: 229,
    });
  }
}
// Put text on the real clipboard by copying it from a scratch textarea. Copying moves focus out of
// the field, which retires a draft, so clip before typing one.
export async function clip(text: string) {
  const source = document.createElement("textarea");
  source.value = text;
  document.body.append(source);
  source.focus();
  source.select();
  await userEvent.copy();
  source.remove();
}
// Paste the clipboard at a selection of the input; true when the field took the paste.
export async function paste(start?: number, end?: number) {
  const element = input.element();
  if (!(element instanceof HTMLInputElement)) {
    throw new Error("Missing TagInput");
  }
  if (document.activeElement !== element) {
    await userEvent.click(input);
  }
  const from = start ?? element.value.length;
  element.setSelectionRange(from, end ?? from);
  events.length = 0;
  await userEvent.paste();
  const pasted = events.find((event) => event.type === "paste");
  if (!pasted) {
    throw new Error("No paste event");
  }
  return pasted.defaultPrevented;
}
export function deferred() {
  let resolve: (value?: unknown) => void = () => {
    throw new Error("Promise not initialized");
  };
  const promise = new Promise<unknown>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}
