import { afterEach, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  amountInput,
  businessCloses,
  button,
  DEFAULTS,
  dialog,
  discardPrompt,
  Editor,
  endings,
  harness,
  nameInput,
  renderOverlay,
  resetHarness,
  respond,
  slot,
} from "#test/overlay-form.tsx";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

afterEach(resetHarness);

// Replace the amount with a raw draft no number parses from, as a user does: select it all, then
// type a minus sign.
async function typeRawAmount() {
  await userEvent.tripleClick(amountInput);
  await userEvent.keyboard("-");
  await expect.element(amountInput).toHaveValue("-");
}

function businessActions() {
  if (!harness.actions) {
    throw new Error("Expected the business actions");
  }
  return harness.actions;
}

it("closes clean and edit-and-revert overlays at once and prompts for a local draft alone", async () => {
  const clean = await renderOverlay(<Editor />);
  await userEvent.click(button("Cancel"));
  await expect.poll(() => endings.mock.calls).toStrictEqual([["dismissed"]]);
  await clean.unmount();
  endings.mockReset();
  const reverted = await renderOverlay(<Editor />);
  await userEvent.fill(nameInput, "Changed");
  await userEvent.fill(nameInput, "Sam");
  await userEvent.click(button("Close"));
  await expect.poll(() => endings.mock.calls).toStrictEqual([["dismissed"]]);
  await expect.element(discardPrompt).not.toBeInTheDocument();
  await reverted.unmount();
  endings.mockReset();
  await renderOverlay(<Editor />);
  await typeRawAmount();
  expect(harness.native.read().amount).toBe(5);
  // A press on Cancel would first blur the field, which settles its draft back to the last number;
  // Escape asks to close while the draft is still raw.
  await userEvent.keyboard("{Escape}");
  await expect.element(discardPrompt).toBeVisible();
  expect(endings).not.toHaveBeenCalled();
});

it("shares one discard decision across close requests and returns focus on Keep editing", async () => {
  await renderOverlay(<Editor hasBusinessActions discardTitle="Discard changes to this item?" />);
  await userEvent.fill(nameInput, "Changed");
  await userEvent.keyboard("{Escape}");
  await expect.element(discardPrompt).toMatchTextContent("Discard changes to this item?");
  // Nested in the overlay, the prompt still draws its own backdrop over it: just inside the
  // overlay's corner, outside the prompt, the backdrop is the topmost element.
  const backdrop = slot("alert-dialog-overlay");
  const corner = dialog.element().getBoundingClientRect();
  expect(backdrop).not.toBeNull();
  expect(document.elementFromPoint(corner.left + 2, corner.top + 2)).toBe(backdrop);
  await expect.element(button("Keep editing")).toHaveFocus();
  // The prompt holds the pointer and keyboard, so later close requests and the refused submit and
  // Reset come from business code.
  const actions = businessActions();
  void actions.requestClose().then(businessCloses);
  void actions.requestClose().then(businessCloses);
  void actions.requestClose().then(businessCloses);
  expect(page.getByRole("alertdialog").elements()).toHaveLength(1);
  // A pending discard decision refuses submission and Reset.
  await actions.submitAction();
  expect(actions.resetAction()).toBe(false);
  expect(respond).not.toHaveBeenCalled();
  await userEvent.click(button("Keep editing"));
  await expect.poll(() => businessCloses.mock.calls).toStrictEqual([[false], [false], [false]]);
  expect(endings).not.toHaveBeenCalled();
  await expect.element(discardPrompt).not.toBeInTheDocument();
  await expect.element(nameInput).toHaveFocus();
  await userEvent.click(button("Close twice"));
  await userEvent.click(button("Discard"));
  await expect.poll(() => businessCloses.mock.calls.slice(3)).toStrictEqual([[true], [true]]);
  expect(endings.mock.calls).toStrictEqual([["dismissed"]]);
});

it("resets to the opening values and clears a draft at equal values without closing", async () => {
  await renderOverlay(<Editor showReset hasBusinessActions />);
  await userEvent.fill(nameInput, "Changed");
  await typeRawAmount();
  // A press on Reset would first blur the field and settle its draft; business code resets while
  // the draft is still raw.
  expect(businessActions().resetAction()).toBe(true);
  expect(harness.native.read()).toStrictEqual(DEFAULTS);
  await expect.element(amountInput).toHaveValue("5");
  await expect.element(nameInput).toHaveValue("Sam");
  await typeRawAmount();
  expect(harness.native.read()).toStrictEqual(DEFAULTS);
  expect(businessActions().resetAction()).toBe(true);
  await expect.element(amountInput).toHaveValue("5");
  // A server issue at the opening values clears too: only the semantic Reset retires it.
  respond.mockRejectedValueOnce(new TenonRemoteException(TENON_ERRORS.EMAIL_TAKEN));
  await userEvent.click(button("Save"));
  await expect.element(nameInput).toHaveAttribute("aria-invalid", "true");
  await userEvent.click(button("Reset"));
  await expect.element(nameInput).toHaveAttribute("aria-invalid", "false");
  expect(document.body.textContent).not.toContain("This email address is already in use.");
  await expect.element(dialog).toBeVisible();
  expect(endings).not.toHaveBeenCalled();
  expect(respond).toHaveBeenCalledOnce();
});
