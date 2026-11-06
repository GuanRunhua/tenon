import { StrictMode, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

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

afterEach(() => {
  endings.mockReset();
  respond.mockReset();
  vi.restoreAllMocks();
});

function mount(element: ReactNode) {
  return render(element, {
    wrapper: ({ children }) => (
      <StrictMode>
        <I18nextProvider i18n={createI18n()}>
          <Interaction>{children}</Interaction>
        </I18nextProvider>
      </StrictMode>
    ),
  });
}

const panel = page.getByRole("dialog");
const discardPrompt = page.getByRole("alertdialog");
const labelInput = page.getByRole("textbox", { name: "Label" });
const quantityInput = page.getByRole("textbox", { name: "Quantity" });
function button(name: string) {
  return page.getByRole("button", { name, exact: true });
}
// The overlay's message box takes focus and has no role.
function messageBox() {
  return document.querySelector<HTMLElement>('[data-slot="overlay-form-message"] p');
}

it("opens as the right-side panel with its header, body and footer", async () => {
  await page.viewport(1280, 800);
  await mount(<ItemEditor />);
  await expect.element(panel).toBeVisible();
  const popup = panel.element();
  expect(popup.getBoundingClientRect().width).toBe(384);
  expect(popup.getAttribute("data-slot")).toBe("sheet-content");
  expect(popup.getAttribute("data-side")).toBe("right");
  // On the right, inside the floating gap.
  const gap = Number.parseFloat(getComputedStyle(popup).getPropertyValue("--float-gap"));
  expect(gap).toBeGreaterThan(0);
  await expect.poll(() => Math.round(popup.getBoundingClientRect().right)).toBe(1280 - gap);
  expect(popup.getBoundingClientRect().left).toBeGreaterThan(640);
  // The Sheet's own header and footer slots around the body.
  const title = panel.getByRole("heading", { name: "Edit item" }).element();
  expect(popup.querySelector('[data-slot="sheet-header"]')?.contains(title)).toBe(true);
  const body = popup.querySelector("form")?.parentElement;
  expect(body?.dataset.slot).toBe("sheet-body");
  expect(body?.contains(title)).toBe(false);
  const footer = popup.querySelector('[data-slot="sheet-footer"]');
  expect(footer?.parentElement).toBe(popup);
  expect(body?.contains(footer ?? null)).toBe(false);
  expect(popup.lastElementChild).toBe(button("Close").element());
  await expect.element(labelInput).toHaveFocus();
});

it("forwards a caller className while keeping the shared 384px panel width", async () => {
  await page.viewport(1280, 800);
  await mount(<ItemEditor className="w-[40rem]" />);
  await expect.element(panel).toBeVisible();
  await expect.element(panel).toHaveClass("w-[40rem]");
  expect(panel.element().getBoundingClientRect().width).toBe(384);
});

it("applies a confirmed edit and closes, and prompts with its own copy for a draft", async () => {
  await mount(<ItemEditor />);
  // A raw draft no number parses from, typed as a user does.
  await userEvent.tripleClick(quantityInput);
  await userEvent.keyboard("-");
  await expect.element(quantityInput).toHaveValue("-");
  // A press on Cancel would first blur the field, which settles its draft back to the last number;
  // Escape asks to close while the draft is still raw.
  await userEvent.keyboard("{Escape}");
  await expect.element(discardPrompt).toMatchTextContent("Discard changes to this item?");
  await userEvent.click(button("Keep editing"));
  await expect.element(discardPrompt).not.toBeInTheDocument();
  await userEvent.tripleClick(quantityInput);
  await userEvent.keyboard("9");
  await expect.element(quantityInput).toHaveValue("9");
  await userEvent.click(button("Apply"));
  await expect.poll(() => respond.mock.calls).toStrictEqual([[{ label: "Bolts", quantity: 9 }]]);
  await expect.poll(() => endings.mock.calls).toStrictEqual([["completed"]]);
  await expect.element(panel).not.toBeInTheDocument();
});

it("words an unconfirmed write for the panel", async () => {
  respond.mockRejectedValue(new TenonCommunicationException("timeout"));
  await mount(<ItemEditor />);
  await userEvent.click(button("Apply"));
  await expect
    .poll(() => messageBox()?.textContent)
    .toBe(
      "This change may already be saved. Close this panel and check the list before saving again.",
    );
  await expect.poll(() => document.activeElement === messageBox()).toBe(true);
});

it("takes unconfirmed copy and a result step in the panel's own parts", async () => {
  respond.mockRejectedValueOnce(new TenonCommunicationException("timeout"));
  await mount(<ResultDrawer />);
  await userEvent.click(button("Apply"));
  await expect.poll(() => messageBox()?.textContent).toBe("Check your activity first.");
  await userEvent.fill(labelInput, "Changed");
  await userEvent.click(button("Apply"));
  await expect.element(panel.getByText("Applied", { exact: true })).toBeVisible();
  // The result step has no role; it replaces the form inside the Sheet's body.
  const result = document.querySelector('[data-slot="overlay-form-result"]');
  expect(result?.textContent).toBe("Applied");
  expect(result?.parentElement?.getAttribute("data-slot")).toBe("sheet-body");
  expect(panel.element().querySelector("form")).toBeNull();
  const footer = document.querySelector('[data-slot="sheet-footer"]');
  expect(
    Array.from(footer?.querySelectorAll("button") ?? [], (item) => item.textContent),
  ).toStrictEqual(["Done"]);
  await userEvent.click(button("Done"));
  await expect.poll(() => endings.mock.calls).toStrictEqual([["dismissed"]]);
  await expect.element(discardPrompt).not.toBeInTheDocument();
});

it("rejects a dialog form as a configuration error", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await expect(mount(<Mismatched />)).rejects.toThrow(
    "TenonDrawerForm requires a form from useTenonDrawerForm",
  );
});
