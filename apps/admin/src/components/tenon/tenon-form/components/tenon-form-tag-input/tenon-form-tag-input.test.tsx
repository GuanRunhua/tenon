// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { act, useEffect } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { createI18n } from "#/lib/factories/i18n.factory.ts";

import { useTenonFormFields } from "../../hooks/use-tenon-form-fields.tsx";
import { TenonForm } from "../../tenon-form.tsx";
import type { TagCondition, TenonFormTagInputProps } from "../../types/tenon-form-tag.types.ts";

type Model = {
  tags: string[] | null | undefined;
  other: string[];
  readonlyTags: readonly string[];
};
const DEFAULTS: Model = {
  tags: ["React", "TypeScript"],
  other: ["Other"],
  readonlyTags: ["Readonly"],
};
type Props = {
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
const submissions: Model[] = [];
const writes: unknown[] = [];
const i18n = createI18n();
let root: ReturnType<typeof createRoot> | undefined;
let current: ReturnType<typeof useHarnessForm>;
let escapes = 0;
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
function Harness(props: Props) {
  const form = useHarnessForm(props);
  const { TenonFormTagInput } = useTenonFormFields(form);
  useEffect(() => {
    current = form;
  }, [form]);
  return (
    <TenonForm
      form={form}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          escapes += 1;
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
      <button type="button" id="outside">
        Outside
      </button>
    </TenonForm>
  );
}
async function mount(props: Props = {}) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  await render(<Harness {...props} />);
}
async function render(element: ReactNode) {
  await act(async () => root?.render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>));
}
function input() {
  const node = document.querySelector('input[data-slot="tag-input-control"]');
  if (!(node instanceof HTMLInputElement)) {
    throw new Error("Missing TagInput");
  }
  return node;
}
function chips() {
  return [...document.querySelectorAll<HTMLElement>('[data-slot="tag-chip"]')];
}
async function type(value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  await act(async () => {
    input().focus();
    descriptor?.set?.call(input(), value);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function key(keyValue: string, target: HTMLElement = input(), composing = false) {
  let allowed = false;
  await act(async () => {
    allowed = target.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: keyValue,
        bubbles: true,
        cancelable: true,
        isComposing: composing,
      }),
    );
  });
  return allowed;
}
async function click(label: string) {
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (item) => item.getAttribute("aria-label") === label || item.textContent === label,
  );
  if (!button) {
    throw new Error(`Missing button ${label}`);
  }
  await act(async () => button.click());
}
async function paste(text: string, start = input().value.length, end = start) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { getData: () => text } });
  await act(async () => {
    input().setSelectionRange(start, end);
    input().dispatchEvent(event);
  });
  return event.defaultPrevented;
}
async function focus(node: HTMLElement) {
  await act(async () => node.focus());
}
async function submit() {
  await act(async () => current.handleSubmit());
}
function outside() {
  const node = document.querySelector("#outside");
  if (!(node instanceof HTMLElement)) {
    throw new Error("Outside missing");
  }
  return node;
}
function deferred() {
  let resolve: (value?: unknown) => void = () => {
    throw new Error("Promise not initialized");
  };
  const promise = new Promise<unknown>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  submissions.length = 0;
  writes.length = 0;
  escapes = 0;
});

it("appends trimmed exact-unique tags with one native registration and no redundant writes", async () => {
  await mount();
  expect(Object.values(current.fieldInfo).filter((entry) => entry?.instance)).toHaveLength(1);
  expect(input().getAttribute("role")).toBeNull();
  expect(input().getAttribute("aria-haspopup")).toBeNull();
  await type("  New  tag  ");
  expect(await key("Enter")).toBe(false);
  expect(current.state.values.tags).toStrictEqual(["React", "TypeScript", "New  tag"]);
  expect(writes).toHaveLength(1);
  await type("React");
  await key("Enter");
  expect(writes).toHaveLength(1);
  expect(document.body.textContent).toContain("Tag already exists");
  expect(input().value).toBe("");
  expect(document.activeElement).toBe(input());
  await type("  ");
  await key("Enter");
  expect(writes).toHaveLength(1);
  await type("react");
  await key("Enter");
  expect(current.state.values.tags).toContain("react");
  expect(await key("Enter")).toBe(true);
});
it("protects Enter, Escape and deletion throughout composition", async () => {
  await mount();
  await type("中文");
  await act(async () =>
    input().dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })),
  );
  expect(document.body.textContent).not.toContain("Press Enter");
  await key("Enter");
  await key("Backspace");
  await key("Escape");
  expect(writes).toHaveLength(0);
  expect(input().value).toBe("中文");
  expect(escapes).toBe(0);
  await act(async () =>
    input().dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })),
  );
  await key("Enter");
  expect(current.state.values.tags).toContain("中文");
  await key("Backspace", input(), true);
  expect(current.state.values.tags).toContain("中文");
});
it("merges multiline paste at its selection in one write and keeps invalid business values", async () => {
  await mount({ schema: true });
  await type("abCD");
  expect(await paste("x\ny\nReact\ny", 1, 3)).toBe(true);
  expect(current.state.values.tags).toStrictEqual(["React", "TypeScript", "ax", "y", "yD"]);
  expect(writes).toHaveLength(1);
  expect(input().value).toBe("");
  expect(document.activeElement).toBe(input());
  expect(document.body.textContent).toContain("Tags added: 3; duplicates skipped: 1");
  expect(current.state.isValid).toBe(false);
  expect(await paste("x,y;z")).toBe(false);
});
it("clears all-empty paste silently and counts intra-batch duplicates without extra writes", async () => {
  await mount();
  await paste(" \n\t\n");
  expect(writes).toHaveLength(0);
  expect(document.querySelector('[role="status"]')).toBeNull();
  await paste("React\nReact");
  expect(writes).toHaveLength(0);
  expect(document.body.textContent).toContain("already exists");
  await paste("Vue\nVue\n React \nVue");
  expect(writes).toHaveLength(1);
  expect(current.state.values.tags).toStrictEqual(["React", "TypeScript", "Vue"]);
  expect(document.body.textContent).toContain("Tags added: 1; duplicates skipped: 3");
});
it("preserves raw duplicate and blank occurrences and removes exactly the chosen occurrence", async () => {
  await mount({ defaults: { ...DEFAULTS, tags: ["React", "React", "", " ", " React "] } });
  expect(chips()).toHaveLength(5);
  expect(chips().filter((chip) => chip.dataset.anomaly === "true")).toHaveLength(4);
  const removals = document.querySelectorAll<HTMLButtonElement>("[data-tag-remove]");
  await act(async () => removals[1]?.click());
  expect(current.state.values.tags).toStrictEqual(["React", "", " ", " React "]);
  expect(chips()[0]?.dataset.anomaly).toBe("false");
  await type("React");
  await key("Enter");
  expect(writes).toHaveLength(1);
});
it("keeps an active draft through internal focus, occurrence removal and external committed changes", async () => {
  await mount({ allowClear: true });
  await type("Draft");
  expect(document.body.textContent).toContain("Press Enter");
  const chip = chips()[0];
  if (!chip) {
    throw new Error("Missing chip");
  }
  await focus(chip);
  expect(input().value).toBe("Draft");
  expect(document.body.textContent).not.toContain("Press Enter");
  await click("Remove React");
  expect(input().value).toBe("Draft");
  await act(async () => current.setFieldValue("tags", ["External"]));
  expect(input().value).toBe("Draft");
  await act(async () => current.setFieldValue("other", ["Unrelated"]));
  expect(input().value).toBe("Draft");
  await focus(outside());
  expect(input().value).toBe("");
  expect(current.state.values.tags).toStrictEqual(["External"]);
});
it("retains pending text when the focused remove control disappears", async () => {
  await mount();
  await type("Draft");
  const remove = chips()[0]?.querySelector("button");
  if (!(remove instanceof HTMLButtonElement)) {
    throw new Error("Missing focused remove control");
  }
  await focus(remove);
  const original = current.state.values.tags;
  let focusAtRemoval: Element | null | undefined;
  const subscription = current.store.subscribe(() => {
    if (current.state.values.tags !== original && focusAtRemoval === undefined) {
      focusAtRemoval = document.activeElement;
    }
  });
  await click("Remove React");
  subscription.unsubscribe();
  expect(focusAtRemoval).toBe(input());
  expect(input().value).toBe("Draft");
  expect(document.activeElement).toBe(input());
  expect(current.state.values.tags).toStrictEqual(["TypeScript"]);
});
it("uses accepted Escape and chip deletion priorities without clearing confirmed tags", async () => {
  await mount();
  await type("Draft");
  expect(await key("Escape")).toBe(false);
  expect(input().value).toBe("");
  expect(escapes).toBe(0);
  expect(await key("Escape")).toBe(true);
  expect(escapes).toBe(1);
  const chip = chips()[0];
  if (!chip) {
    throw new Error("Chip missing");
  }
  await focus(chip);
  await key("Escape", chip);
  expect(document.activeElement).toBe(input());
  await focus(chip);
  await key("Delete", chip);
  expect(current.state.values.tags).toStrictEqual(["TypeScript"]);
  expect(document.activeElement).toBe(chips()[0]);
  await focus(input());
  await key("Backspace");
  expect(current.state.values.tags).toStrictEqual([]);
});
it.each([{ tags: null }, { tags: undefined }, { tags: [] }])(
  "preserves absent or empty containers until an actual tag mutation, and reads them as empty: $tags",
  async ({ tags }) => {
    await mount({ defaults: { ...DEFAULTS, tags }, allowClear: true, allow: [] });
    await type("Draft");
    await click("Clear tags");
    expect(current.state.values.tags).toBe(tags);
    expect(writes).toHaveLength(0);
    await submit();
    expect(submissions).toHaveLength(1);
    await type("New");
    await key("Enter");
    expect(current.state.values.tags).toStrictEqual(["New"]);
    await click("Clear tags");
    expect(current.state.values.tags).toStrictEqual([]);
    await mount({ defaults: { ...DEFAULTS, tags }, mode: "readOnly" });
    expect(document.querySelector("[data-slot='tag-chip']")).toBeNull();
    expect(document.body.textContent).toContain("—Empty");
  },
);
it("clears equal-value reset, window departure and new binding without restoring drafts", async () => {
  await mount();
  await type("Draft");
  await act(async () => current.reset());
  expect(input().value).toBe("");
  await type("Window");
  await act(async () => window.dispatchEvent(new Event("blur")));
  expect(input().value).toBe("");
  await type("Binding");
  await mount({ name: "other" });
  expect(input().value).toBe("");
  expect(current.state.values.other).toStrictEqual(["Other"]);
});
it.each(["readOnly", "disabled", "hidden"] as const)(
  "retires draft on %s while registered strict rules keep blocking",
  async (mode) => {
    await mount({ allow: [], defaults: { ...DEFAULTS, tags: ["React", "React", " "] } });
    await type("Draft");
    await mount({ allow: [], mode, defaults: { ...DEFAULTS, tags: ["React", "React", " "] } });
    await submit();
    expect(submissions).toHaveLength(0);
    expect(Object.values(current.fieldInfo).filter((entry) => entry?.instance)).toHaveLength(1);
    expect(document.body.textContent).toContain("Remove duplicate tags before submitting");
    expect(document.querySelector("[data-tag-remove]")).toBeNull();
    await mount({ mode });
    const renderedInput = document.querySelector<HTMLInputElement>("input");
    expect({
      hasInput: renderedInput !== null,
      isDisabled: renderedInput?.disabled ?? false,
    }).toStrictEqual({ hasInput: mode === "disabled", isDisabled: mode === "disabled" });
    await mount();
    expect(input().value).toBe("");
  },
);
it("keeps tone independent from permission, preserves business failures and clears only owned errors", async () => {
  await mount({
    defaults: { ...DEFAULTS, tags: ["React", "React"] },
    sync: () => "Business failure",
  });
  await submit();
  expect(submissions).toHaveLength(0);
  expect(document.body.textContent).toContain("Business failure");
  await mount({ tone: "none", allow: [], sync: () => "Business failure" });
  expect(document.body.textContent).toContain("Remove duplicate");
  await mount({
    allow: ["duplicate", "empty_string"],
    tone: "error",
    sync: () => "Business failure",
  });
  expect(document.body.textContent).not.toContain("Remove duplicate tags before submitting");
  expect(document.body.textContent).toContain("Business failure");
  await submit();
  expect(submissions).toHaveLength(0);
});
it("blocks semantic and direct active drafts and clears the intrinsic failure on correction", async () => {
  await mount();
  await type("Draft");
  await act(async () => input().form?.requestSubmit());
  expect(submissions).toHaveLength(0);
  expect(document.body.textContent).toContain("Confirm or clear");
  await submit();
  expect(submissions).toHaveLength(0);
  await key("Enter");
  await submit();
  expect(submissions).toHaveLength(1);
  expect(document.body.textContent).not.toContain("Confirm or clear");
});
it("rechecks allowance and draft during later form-level async validation", async () => {
  const gate = deferred();
  const entered = vi.fn<() => Promise<unknown>>(() => gate.promise);
  await mount({ defaults: { ...DEFAULTS, tags: ["React", "React"] }, formAsync: entered });
  let pending: Promise<void> | undefined;
  await act(async () => {
    pending = current.handleSubmit();
  });
  await act(async () => {
    await vi.waitFor(() => expect(entered).toHaveBeenCalled());
  });
  await mount({ allow: [], formAsync: () => gate.promise });
  await act(async () => {
    gate.resolve();
    await pending;
  });
  expect(submissions).toHaveLength(0);
  const gate2 = deferred();
  const entered2 = vi.fn<() => Promise<unknown>>(() => gate2.promise);
  await act(async () => current.setFieldValue("tags", ["Valid"]));
  await mount({ formAsync: entered2 });
  await act(async () => {
    pending = current.handleSubmit();
  });
  await act(async () => {
    await vi.waitFor(() => expect(entered2).toHaveBeenCalled());
  });
  await type("Late draft");
  await act(async () => {
    gate2.resolve();
    await pending;
  });
  expect(submissions).toHaveLength(0);
});
it("publishes canonical restrictions synchronously and permits relaxation before async settlement", async () => {
  const gate = deferred();
  const entered = vi.fn<() => Promise<unknown>>(() => gate.promise);
  await mount({ allow: [], formAsync: entered });
  let pending: Promise<void> | undefined;
  await act(async () => {
    pending = current.handleSubmit();
  });
  await act(async () => {
    await vi.waitFor(() => expect(entered).toHaveBeenCalled());
  });
  await act(async () => {
    current.setFieldValue("tags", ["React", "React"]);
    expect(current.getFieldMeta("tags")?.errorMap.onSubmit).toBeDefined();
  });
  await mount({ formAsync: () => gate.promise });
  await act(async () => {
    gate.resolve();
    await pending;
  });
  expect(submissions).toHaveLength(1);
});
it("retains a form-async business replacement after policy relaxation", async () => {
  const gate = deferred();
  const entered = vi.fn<() => Promise<unknown>>(() => gate.promise);
  await mount({ formAsync: entered });
  let pending: Promise<void> | undefined;
  await act(async () => {
    pending = current.handleSubmit();
  });
  await act(async () => {
    await vi.waitFor(() => expect(entered).toHaveBeenCalled());
  });
  await act(async () => current.setFieldValue("tags", ["React", "React"]));
  await mount({ allow: [], formAsync: () => gate.promise });
  await act(async () => {
    gate.resolve({ fields: { tags: "Remote business failure" } });
    await pending;
  });
  await mount();
  expect(document.body.textContent).toContain("Remote business failure");
  expect(document.body.textContent).not.toContain("Remove duplicate tags before submitting");
  expect(submissions).toHaveLength(0);
});
it("keeps caller asyncAlways/schema failures and readonly-container writes under the actual generic member", async () => {
  await mount({ async: async () => "Async business failure", schema: true });
  await submit();
  expect(submissions).toHaveLength(0);
  expect(document.body.textContent).toContain("Async business failure");
  await mount({ name: "readonlyTags" });
  await type("Fresh");
  await key("Enter");
  expect(current.state.values.readonlyTags).toStrictEqual(["Readonly", "Fresh"]);
});
it("targets all preexisting duplicate hits concurrently, restarts and cancels effects on replacement", async () => {
  const cancel = vi.fn<() => void>();
  const animate = vi.fn<
    (keyframes: Keyframe[], options: KeyframeAnimationOptions) => { cancel: () => void }
  >((_keyframes, _options) => ({
    cancel,
  }));
  Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: animate });
  try {
    await mount({ defaults: { ...DEFAULTS, tags: ["React", "React"] } });
    await type("React");
    await key("Enter");
    expect(animate).toHaveBeenCalledTimes(2);
    expect(animate.mock.calls[0]?.[1]).toStrictEqual({ duration: 600, easing: "ease-in-out" });
    await type("React");
    await key("Enter");
    expect(animate).toHaveBeenCalledTimes(4);
    expect(cancel).toHaveBeenCalledTimes(2);
    await act(async () => current.setFieldValue("tags", ["Replacement", "Replacement"]));
    expect(cancel).toHaveBeenCalledTimes(4);
    expect(document.querySelector('[data-rejected="true"]')).toBeNull();
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, "animate");
  }
});

it("keeps default Clear absent, surfaces hidden semantic failure and retains newer business ownership", async () => {
  await mount({ defaults: { ...DEFAULTS, tags: ["React", "React"] }, allow: [], mode: "hidden" });
  await act(async () => document.querySelector("form")?.requestSubmit());
  expect(document.querySelector('[data-slot="form-summary"]')?.textContent).toContain("Skills");
  expect(submissions).toHaveLength(0);
  await act(async () =>
    current.setFieldMeta("tags", (previous) => ({
      ...previous,
      errorMap: { ...previous.errorMap, onSubmit: ["New business failure"] },
    })),
  );
  await mount();
  expect(document.body.textContent).toContain("New business failure");
  expect(document.querySelector('button[aria-label="Clear tags"]')).toBeNull();
});
it.each([
  { allow: ["duplicate"], values: ["React", "React"], valid: true },
  { allow: ["empty_string"], values: ["React", "React"], valid: false },
  { allow: ["duplicate"], values: [" "], valid: false },
  { allow: ["empty_string"], values: [" "], valid: true },
] satisfies { allow: TagCondition[]; values: string[]; valid: boolean }[])(
  "enforces only omitted structural permissions: $allow / $values",
  async ({ allow, values, valid }) => {
    await mount({ allow, defaults: { ...DEFAULTS, tags: values }, tone: "error" });
    await submit();
    expect(submissions).toHaveLength(valid ? 1 : 0);
  },
);
it("preserves native caller asyncAlways precedence while the generated guard retains sync failures", async () => {
  await mount({ sync: () => "Sync business failure" });
  await submit();
  expect(submissions).toHaveLength(0);
  expect(document.body.textContent).toContain("Sync business failure");
  await mount({ sync: () => "Sync business failure", async: async () => undefined });
  await submit();
  expect(submissions).toHaveLength(1);
  await mount({ async: async () => "Async business failure" });
  await submit();
  expect(submissions).toHaveLength(1);
  expect(document.body.textContent).toContain("Async business failure");
});
it("uses static duplicate emphasis under reduced motion and hits only preexisting batch values", async () => {
  const cancel = vi.fn<() => void>();
  const animate = vi.fn<
    (keyframes: Keyframe[], options: KeyframeAnimationOptions) => { cancel: () => void }
  >((_frames, _options) => ({ cancel }));
  Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: animate });
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  try {
    await mount({ tone: "none" });
    await type("React");
    await key("Enter");
    expect(animate).not.toHaveBeenCalled();
    expect(document.querySelectorAll('[data-rejected="true"]')).toHaveLength(1);
    expect(document.body.textContent).toContain("already exists");
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    await paste("React\nVue\nVue");
    expect(animate).toHaveBeenCalledTimes(1);
    expect(current.state.values.tags).toStrictEqual(["React", "TypeScript", "Vue"]);
    expect(chips().at(-1)?.dataset.rejected).toBe("false");
    await focus(outside());
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-rejected="true"]')).toBeNull();
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, "animate");
  }
});

it("recovers a still-registered hidden field under default native async timing", async () => {
  await mount({
    defaults: { ...DEFAULTS, tags: ["React", "React", " "] },
    mode: "hidden",
    allow: [],
    asyncAlways: false,
  });
  await submit();
  expect(submissions).toHaveLength(0);
  await act(async () => current.setFieldValue("tags", ["React", "TypeScript"]));
  await submit();
  expect(submissions).toHaveLength(1);
});

it("delegates blank pointer space to the input without replacing selected text", async () => {
  await mount();
  await type("Draft");
  const chip = chips()[0];
  if (!chip) {
    throw new Error("Missing chip");
  }
  await focus(chip);
  const group = document.querySelector('[data-slot="tag-input"]');
  if (!(group instanceof HTMLElement)) {
    throw new Error("Missing group");
  }
  await act(async () =>
    group.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true })),
  );
  expect(document.activeElement).toBe(input());
  expect(input().value).toBe("Draft");
  await focus(chip);
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(chip);
  selection?.removeAllRanges();
  selection?.addRange(range);
  await act(async () =>
    group.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true })),
  );
  expect(document.activeElement).toBe(chip);
  selection?.removeAllRanges();
});
it("retires a late exact owned result while keeping a newer business slot", async () => {
  await mount({ allow: [], defaults: { ...DEFAULTS, tags: ["React", "React"] } });
  await submit();
  const retired = current.getFieldMeta("tags")?.errorMap.onSubmit;
  await mount();
  await act(async () =>
    current.setFieldMeta("tags", (previous) => ({
      ...previous,
      errorMap: { ...previous.errorMap, onSubmit: retired },
    })),
  );
  expect(document.body.textContent).not.toContain("Remove duplicate tags before submitting");
  await act(async () =>
    current.setFieldMeta("tags", (previous) => ({
      ...previous,
      errorMap: { ...previous.errorMap, onSubmit: "Newer business error" },
    })),
  );
  await mount({ tone: "none" });
  expect(document.body.textContent).toContain("Newer business error");
});
