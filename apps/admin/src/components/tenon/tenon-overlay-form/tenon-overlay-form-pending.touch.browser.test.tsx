import { afterEach, expect, it } from "vite-plus/test";
import { cdp, userEvent } from "vite-plus/test/browser";
import type { Locator } from "vite-plus/test/browser";

import { ConfirmingEditor } from "#test/overlay-form-pending.tsx";
import {
  amountInput,
  button,
  dialog,
  discardPrompt,
  Editor,
  endings,
  harness,
  nameInput,
  renderOverlay,
  resetHarness,
  respond,
} from "#test/overlay-form.tsx";
import { centre, touch } from "#test/pointer.ts";

afterEach(async () => {
  resetHarness();
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

// A finger touch at an element's centre, through Chromium's touch emulation.
async function tap(locator: Locator) {
  await touch("touchStart", centre(locator));
  await touch("touchEnd");
}

it("cancels a pending touch on another field without moving focus and lets it through once the save settles", async () => {
  const save = Promise.withResolvers<false>();
  respond.mockReturnValue(save.promise);
  await renderOverlay(<Editor />);
  const primary = button("Save");
  await userEvent.click(nameInput);
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => respond).toHaveBeenCalledOnce();
  await expect.element(primary).toHaveAttribute("aria-busy", "true");
  // A touch on another field is cancelled and stopped before it reaches the field, so it cannot
  // move focus; the same touch reaches the field once the save settles.
  const touches: boolean[] = [];
  amountInput.element().addEventListener("touchstart", (event) => {
    touches.push(event.defaultPrevented);
  });
  await tap(amountInput);
  expect(touches).toStrictEqual([]);
  await expect.element(nameInput).toHaveFocus();
  save.resolve(false);
  await expect.element(primary).toHaveAttribute("aria-busy", "false");
  await expect.element(amountInput).not.toHaveAttribute("readonly");
  await tap(amountInput);
  expect(touches).toStrictEqual([false]);
});

it("lets a touch answer a confirmation rendered among the fields while the save is pending", async () => {
  await renderOverlay(<ConfirmingEditor />);
  // The modal prompt hides the overlay from the accessibility tree, so the primary is kept from
  // before the press.
  const primary = button("Save").element();
  await userEvent.fill(nameInput, "Changed");
  await userEvent.click(primary);
  await expect.element(primary).toHaveAttribute("aria-busy", "true");
  await expect.element(discardPrompt).toMatchTextContent("Save this item?");
  await expect.element(button("Not now")).toHaveFocus();
  // A touch reaches the portalled prompt uncancelled: declining writes nothing and keeps the
  // overlay open.
  const touches: boolean[] = [];
  button("Not now")
    .element()
    .addEventListener("touchstart", (event) => {
      touches.push(event.defaultPrevented);
    });
  await tap(button("Not now"));
  expect(touches).toStrictEqual([false]);
  await expect.element(primary).toHaveAttribute("aria-busy", "false");
  expect(respond).not.toHaveBeenCalled();
  expect(endings).not.toHaveBeenCalled();
  await expect.element(dialog).toBeVisible();
  expect(harness.native.read().name).toBe("Changed");
  await expect.element(discardPrompt).not.toBeInTheDocument();
});
