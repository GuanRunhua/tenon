import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { useTenonDialogForm } from "#/components/tenon/tenon-dialog-form/hooks/use-tenon-dialog-form.ts";
import { TenonDialogForm } from "#/components/tenon/tenon-dialog-form/tenon-dialog-form.tsx";
import { useTenonFormFields } from "#/components/tenon/tenon-form/hooks/use-tenon-form-fields.tsx";
import {
  button,
  DEFAULTS,
  dialog,
  discardPrompt,
  endings,
  harness,
  nameInput,
  renderOverlay,
  resetHarness,
  respond,
  slot,
} from "#test/overlay-form.tsx";

import type { TenonOverlayFormActions } from "./types/tenon-overlay-form.types.ts";

type Model = typeof DEFAULTS;
// Actions a business kept from the editing step, which outlive the form they submitted.
let heldActions: Pick<TenonOverlayFormActions<Model>, "submitAction" | "resetAction"> | undefined;

afterEach(() => {
  resetHarness();
  heldActions = undefined;
});

// A result step: the awaited save sets its state and keeps the overlay open, as credentials do.
function ResultEditor({
  renderResult = (name) => <p>Saved {name}</p>,
  absentResult,
  cancelLabel,
  hasBusinessActions = false,
}: {
  renderResult?: (name: string) => ReactNode;
  absentResult?: null | false;
  cancelLabel?: string;
  hasBusinessActions?: boolean;
}) {
  const [issued, setIssued] = useState<string>();
  const form = useTenonDialogForm({
    defaultValues: DEFAULTS,
    onSubmit: async ({ value }) => {
      setIssued(value.name);
      await respond({ value, reset: () => form.reset() });
      return false;
    },
  });
  useEffect(() => {
    harness.native = {
      read: () => form.store.get().values,
      setName: (name) => form.setFieldValue("name", name),
    };
  }, [form]);
  const { TenonFormInput } = useTenonFormFields(form);
  return (
    <TenonDialogForm
      form={form}
      title={issued ? "Saved item" : "Edit item"}
      cancelLabel={cancelLabel}
      showReset
      resultContent={issued ? renderResult(issued) : absentResult}
      renderActions={
        hasBusinessActions
          ? ({ cancel, submit, submitAction, resetAction }) => (
              <>
                <button
                  type="button"
                  onClick={() => {
                    heldActions = { submitAction, resetAction };
                  }}
                >
                  Business action
                </button>
                {cancel}
                {submit}
              </>
            )
          : undefined
      }
    >
      <TenonFormInput name="name" label="Name" />
    </TenonDialogForm>
  );
}
// A result child that focuses its own action on mount, as a credential slip does.
function FocusedResult() {
  const action = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    action.current?.focus();
  }, []);
  return (
    <button ref={action} type="button">
      Copy result
    </button>
  );
}

// The result wrapper and the footer have no role or name.
function result() {
  return slot("overlay-form-result");
}
function footerButtons() {
  return page
    .elementLocator(slot("dialog-footer") ?? document.body)
    .getByRole("button")
    .elements();
}
const savedCredential = page.getByText("Saved Credential", { exact: true });

async function saveCredential() {
  await userEvent.fill(nameInput, "Credential");
  await userEvent.click(button("Save"));
  await expect.poll(result).not.toBeNull();
}

it("replaces the form with resultContent, resets the native values and leaves one Done action", async () => {
  respond.mockResolvedValue(undefined);
  const screen = await renderOverlay(<ResultEditor />);
  await saveCredential();
  expect(respond.mock.calls[0]?.[0].value.name).toBe("Credential");
  expect(result()?.textContent).toBe("Saved Credential");
  expect(result()?.tabIndex).toBe(-1);
  // The body keeps it; the form and its fields are gone.
  expect(result()?.parentElement?.getAttribute("data-slot")).toBe("dialog-body");
  expect(dialog.element().querySelector("form")).toBeNull();
  await expect.element(page.getByRole("textbox")).not.toBeInTheDocument();
  await expect.element(dialog.getByRole("heading", { name: "Saved item" })).toBeVisible();
  // Credentials leave the native store, and the save never counts as a completed close.
  expect(harness.native.read()).toStrictEqual(DEFAULTS);
  expect(endings).not.toHaveBeenCalled();
  expect(footerButtons()).toHaveLength(1);
  await expect.element(button("Done")).toHaveAttribute("type", "button");
  // The corner close stays beside it.
  await expect.element(dialog.getByRole("button", { name: "Close" })).toBeVisible();
  // The native reset runs once, so a later business write stays.
  harness.native.setName("Later");
  await screen.rerender(<ResultEditor />);
  expect(result()).not.toBeNull();
  expect(harness.native.read().name).toBe("Later");
});

it("uses cancelLabel for the Done action and leaves renderActions out of a result step", async () => {
  respond.mockResolvedValue(undefined);
  await renderOverlay(<ResultEditor hasBusinessActions cancelLabel="Finish" />);
  await expect.element(button("Business action")).toBeVisible();
  await userEvent.click(button("Save"));
  await expect.poll(result).not.toBeNull();
  expect(footerButtons().map((item) => item.textContent)).toStrictEqual(["Finish"]);
});

it("refuses a held submit and Reset once the result replaced the form", async () => {
  respond.mockResolvedValue(undefined);
  await renderOverlay(<ResultEditor hasBusinessActions />);
  await userEvent.click(button("Business action"));
  await saveCredential();
  harness.native.setName("Later");
  await heldActions?.submitAction();
  expect(respond).toHaveBeenCalledOnce();
  expect(heldActions?.resetAction()).toBe(false);
  expect(harness.native.read().name).toBe("Later");
});

it.each([
  ["Done", () => userEvent.click(button("Done"))],
  ["the close button", () => userEvent.click(button("Close"))],
  ["Escape", () => userEvent.keyboard("{Escape}")],
])("closes a result step through %s without a discard prompt", async (_name, close) => {
  respond.mockResolvedValue(undefined);
  await renderOverlay(<ResultEditor />);
  await saveCredential();
  // Even a value written after the reset never prompts in the result step.
  harness.native.setName("Later");
  await close();
  await expect.poll(() => endings.mock.calls).toStrictEqual([["dismissed"]]);
  await expect.element(discardPrompt).not.toBeInTheDocument();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(savedCredential).not.toBeInTheDocument();
});

it("refuses a result close while its save is still pending", async () => {
  const save = Promise.withResolvers<void>();
  respond.mockReturnValue(save.promise);
  await renderOverlay(<ResultEditor />);
  await userEvent.click(button("Save"));
  await expect.poll(result).not.toBeNull();
  await expect.element(button("Done")).toBeDisabled();
  await expect.element(button("Close")).toBeDisabled();
  await userEvent.keyboard("{Escape}");
  expect(endings).not.toHaveBeenCalled();
  await expect.element(dialog).toBeVisible();
  save.resolve();
  await expect.element(button("Done")).toBeEnabled();
  await userEvent.click(button("Done"));
  await expect.poll(() => endings.mock.calls).toStrictEqual([["dismissed"]]);
});

it("keeps the result step after a later failure and still closes without a prompt", async () => {
  respond.mockRejectedValue(new Error("Completion failed"));
  await renderOverlay(<ResultEditor />);
  await saveCredential();
  expect(respond).toHaveBeenCalledOnce();
  await expect.element(savedCredential).toBeVisible();
  await expect.element(page.getByRole("textbox")).not.toBeInTheDocument();
  await userEvent.click(button("Done"));
  await expect.poll(() => endings.mock.calls).toStrictEqual([["dismissed"]]);
  await expect.element(discardPrompt).not.toBeInTheDocument();
});

// StrictMode replays a new child's effect after the shell's, which would hide this order.
it("lets a result child's own mount focus win", async () => {
  respond.mockResolvedValue(undefined);
  await renderOverlay(<ResultEditor renderResult={() => <FocusedResult />} />, {
    isStrict: false,
  });
  await userEvent.click(button("Save"));
  await expect.element(button("Copy result")).toHaveFocus();
});

it("moves focus to the result wrapper when focus was lost with the form", async () => {
  respond.mockResolvedValue(undefined);
  await renderOverlay(<ResultEditor />);
  // The press focuses Save, which leaves with the form.
  await userEvent.click(button("Save"));
  await expect.poll(() => document.activeElement).toBe(result());
});

it("moves focus to the result wrapper when focus sits outside the popup", async () => {
  const save = Promise.withResolvers<void>();
  respond.mockReturnValue(save.promise);
  // Business code outside the popup, such as a toast, can take focus before the result commits;
  // here it does so as the form submits.
  const outside = document.createElement("button");
  document.body.append(outside);
  await renderOverlay(<ResultEditor />);
  document.addEventListener("submit", () => outside.focus(), { capture: true, once: true });
  await userEvent.click(button("Save"));
  await expect.poll(() => document.activeElement).toBe(result());
  save.resolve();
  outside.remove();
});

it.each<[null | false | undefined]>([[undefined], [null], [false]])(
  "treats resultContent %s as absent",
  async (absentResult) => {
    await renderOverlay(<ResultEditor absentResult={absentResult} />);
    await expect.element(nameInput).toHaveValue("Sam");
    expect(result()).toBeNull();
    await userEvent.fill(nameInput, "Kept");
    expect(harness.native.read().name).toBe("Kept");
    await expect.element(button("Save")).toHaveAttribute("type", "submit");
    await expect.element(button("Cancel")).toBeVisible();
    await expect.element(button("Reset")).toBeVisible();
    await userEvent.click(button("Cancel"));
    await expect.element(discardPrompt).toBeVisible();
  },
);
