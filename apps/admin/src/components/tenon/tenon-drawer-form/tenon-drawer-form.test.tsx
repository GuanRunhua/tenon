// @vitest-environment jsdom
import { readFileSync } from "node:fs";

import { act, StrictMode, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import { TenonOverlayInteractionContext } from "#/components/tenon/tenon-overlay-form/hooks/use-tenon-overlay-interaction.ts";
import type {
  TenonOverlayCloseReason,
  TenonOverlayInteraction,
} from "#/components/tenon/tenon-overlay-form/types/tenon-overlay-form.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { TenonCommunicationException } from "@tenon/exceptions";

import { useTenonDrawerForm } from "./hooks/use-tenon-drawer-form.ts";
import { TenonDrawerForm } from "./tenon-drawer-form.tsx";

type Item = { label: string; quantity: number | null };
const ITEM: Item = { label: "Bolts", quantity: 4 };
const endings = vi.fn<(reason: TenonOverlayCloseReason) => void>();
const respond = vi.fn<(item: Item) => unknown>();
let root: ReturnType<typeof createRoot> | undefined;

function Interaction({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const interaction = useMemo<TenonOverlayInteraction>(
    () => ({
      open,
      acceptClose: (reason) => {
        endings(reason);
        setOpen(false);
      },
      exitComplete: () => undefined,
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

// A page-level item editor: its onSubmit would write the copy back to the page form.
function ItemEditor({ className }: { className?: string }) {
  const form = useTenonDrawerForm({
    defaultValues: ITEM,
    onSubmit: ({ value }) => respond(value),
  });
  const { TenonFormInput, TenonFormNumberInput } = useTenonFormFields(form);
  return (
    <TenonDrawerForm
      form={form}
      title="Edit item"
      description="Changes apply to the page form."
      submitLabel="Apply"
      discardTitle="Discard changes to this item?"
      className={className}
    >
      <TenonFormInput name="label" label="Label" />
      <TenonFormNumberInput name="quantity" label="Quantity" />
    </TenonDrawerForm>
  );
}

// The shared additions: a toned submit, its own unconfirmed copy and a result step.
function ResultDrawer() {
  const [isApplied, setIsApplied] = useState(false);
  const form = useTenonDrawerForm({
    defaultValues: ITEM,
    onSubmit: async ({ value }) => {
      await respond(value);
      setIsApplied(true);
      return false;
    },
  });
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDrawerForm
      form={form}
      title="Edit item"
      submitLabel="Apply"
      submitTone="destructive"
      unconfirmedFeedback={{ message: "Check your activity first." }}
      resultContent={isApplied && <p>Applied</p>}
    >
      <TenonFormInput name="label" label="Label" />
    </TenonDrawerForm>
  );
}

// Only a drawer form fits TenonDrawerForm.
function Mismatched() {
  const form = useTenonDialogForm({ defaultValues: ITEM, onSubmit: () => undefined });
  return (
    // @ts-expect-error N1 a dialog form never fits TenonDrawerForm
    <TenonDrawerForm form={form} title="Edit item">
      {null}
    </TenonDrawerForm>
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  endings.mockReset();
  respond.mockReset();
  vi.unstubAllGlobals();
});

async function mount(element: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <StrictMode>
        <I18nextProvider i18n={createI18n()}>
          <Interaction>{element}</Interaction>
        </I18nextProvider>
      </StrictMode>,
    ),
  );
}
function button(label: string) {
  const target = [...document.querySelectorAll("button")].find(
    (item) => item.textContent === label || item.getAttribute("aria-label") === label,
  );
  if (!target) {
    throw new Error(`Missing button ${label}`);
  }
  return target;
}
function input(name: string) {
  const element = document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  if (!element) {
    throw new Error(`Missing input ${name}`);
  }
  return element;
}
async function type(element: HTMLInputElement, value: string) {
  await act(async () => {
    element.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("opens as the right-side floating panel with its header, scrolling body and footer", async () => {
  await mount(<ItemEditor />);
  const panel = document.querySelector<HTMLElement>("[role=dialog]");
  expect(panel?.dataset.slot).toBe("sheet-content");
  expect(panel?.dataset.side).toBe("right");
  expect(panel?.classList.contains("tenon-drawer-form")).toBe(true);
  // The Sheet's own header and footer slots around the scrolling body.
  expect(panel?.querySelector('[data-slot="sheet-header"] h2')?.textContent).toBe("Edit item");
  const body = panel?.querySelector("form")?.parentElement;
  expect(body?.dataset.slot).toBe("sheet-body");
  expect(body?.className).toContain("overflow-y-auto");
  expect(body?.contains(panel?.querySelector("h2") ?? null)).toBe(false);
  const footer = panel?.querySelector('[data-slot="sheet-footer"]');
  expect(footer?.parentElement).toBe(panel);
  expect(footer?.className).toContain("flex-col-reverse");
  expect(body?.contains(footer ?? null)).toBe(false);
  const close = panel?.lastElementChild;
  expect(close?.getAttribute("aria-label")).toBe("Close");
  expect(close?.className).toContain("size-10");
  await vi.waitFor(() => expect(document.activeElement).toBe(input("label")));
});

// The width that wins for a panel: the last declaration of the floating rules naming its selector.
function floatingWidth(selector: string) {
  const css = readFileSync("src/styles/app-frame.css", "utf8").replaceAll(/\/\*[\s\S]*?\*\//g, "");
  const widths = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((rule) => (rule[1] ?? "").split(",").some((item) => item.trim() === selector))
    .flatMap((rule) => [...(rule[2] ?? "").matchAll(/(?:^|[;\s])width:\s*([^;]+);/g)])
    .map((declaration) => declaration[1]?.trim());
  return widths.at(-1);
}

it("stays 480px within the gap by default and widens through a caller className", async () => {
  // The floating rule outranks width utilities, so the caller sets the property it reads.
  expect(floatingWidth('.tenon-drawer-form[data-side="right"]')).toBe(
    "min(var(--tenon-drawer-form-width, 30rem), calc(100% - 2 * var(--float-gap)))",
  );
  // The Detail Sheet keeps its fixed width.
  expect(floatingWidth('.detail-sheet[data-side="right"]')).toBe(
    "min(30rem, calc(100% - 2 * var(--float-gap)))",
  );
  await mount(<ItemEditor className="[--tenon-drawer-form-width:40rem]" />);
  const panel = document.querySelector<HTMLElement>("[role=dialog]");
  expect(panel?.classList.contains("tenon-drawer-form")).toBe(true);
  expect(panel?.classList.contains("[--tenon-drawer-form-width:40rem]")).toBe(true);
});

it("applies a confirmed edit and closes, and prompts with its own copy for a draft", async () => {
  await mount(<ItemEditor />);
  await type(input("quantity"), "-");
  await act(async () => button("Cancel").click());
  expect(document.querySelector("[role=alertdialog]")?.textContent).toContain(
    "Discard changes to this item?",
  );
  await act(async () => button("Keep editing").click());
  await type(input("quantity"), "9");
  await act(async () => button("Apply").click());
  expect(respond).toHaveBeenCalledWith({ label: "Bolts", quantity: 9 });
  expect(endings.mock.calls).toStrictEqual([["completed"]]);
  await vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull());
});

it("words an unconfirmed write for the panel", async () => {
  respond.mockRejectedValue(new TenonCommunicationException("timeout"));
  await mount(<ItemEditor />);
  await act(async () => button("Apply").click());
  const message = document.querySelector('[data-slot="overlay-form-message"] p');
  expect(message?.textContent).toBe(
    "This change may already be saved. Close this panel and check the list before saving again.",
  );
  await vi.waitFor(() => expect(document.activeElement).toBe(message));
});

it("takes a submit tone, unconfirmed copy and a result step in the panel's own parts", async () => {
  respond.mockRejectedValueOnce(new TenonCommunicationException("timeout"));
  await mount(<ResultDrawer />);
  expect(button("Apply").className).toContain("bg-destructive/10");
  await act(async () => button("Apply").click());
  expect(document.querySelector('[data-slot="overlay-form-message"] p')?.textContent).toBe(
    "Check your activity first.",
  );
  await type(input("label"), "Changed");
  await act(async () => button("Apply").click());
  const result = document.querySelector('[data-slot="overlay-form-result"]');
  expect(result?.textContent).toBe("Applied");
  expect(result?.parentElement?.getAttribute("data-slot")).toBe("sheet-body");
  expect(document.querySelector("[role=dialog] form")).toBeNull();
  const footer = document.querySelector('[data-slot="sheet-footer"]');
  expect([...(footer?.querySelectorAll("button") ?? [])].map((item) => item.textContent)).toEqual([
    "Done",
  ]);
  await act(async () => button("Done").click());
  expect(document.querySelector("[role=alertdialog]")).toBeNull();
  expect(endings.mock.calls).toStrictEqual([["dismissed"]]);
});

it("rejects a dialog form as a configuration error", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await expect(mount(<Mismatched />)).rejects.toThrow(
    "TenonDrawerForm requires a form from useTenonDrawerForm",
  );
});
