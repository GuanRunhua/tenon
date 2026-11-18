import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import {
  button,
  columnCheckbox,
  columnsButton,
  gear,
  mountSettings,
  popover,
  setUpSettings,
  waitForClosed,
} from "#test/table-settings.tsx";

// The compact toolbar's Columns sheet: the same live list, without pins, in a bottom sheet.
beforeEach(() => setUpSettings(390));
afterEach(() => {
  localStorage.clear();
});

it("edits columns live in a bottom sheet without pins, resets them and closes on Done", async () => {
  const fixture = await mountSettings({ compact: true });
  expect(gear.query()).toBeNull();
  expect(popover.element().getAttribute("data-side")).toBe("bottom");
  await expect.element(popover.getByRole("button", { name: "Close", exact: true })).toBeVisible();
  expect(popover.getByRole("button", { name: /^(Pin|Unpin) / }).elements()).toHaveLength(0);
  await userEvent.click(columnCheckbox("Email"));
  expect(fixture.result().value.hidden).toStrictEqual(["email", "status"]);
  await expect.element(popover).toBeVisible();
  // Reset and Done share the footer's two columns.
  const reset = button("Reset").element().getBoundingClientRect();
  const done = button("Done").element().getBoundingClientRect();
  expect([reset.top, reset.width]).toStrictEqual([done.top, done.width]);
  expect(reset.right).toBeLessThan(done.left);
  await userEvent.click(button("Reset"));
  expect(fixture.result().value.hidden).toStrictEqual(["status"]);
  await userEvent.click(button("Done"));
  await waitForClosed();
  await expect.poll(() => document.activeElement).toBe(columnsButton.element());
});

it("closes the Columns sheet and disables its button under the column lock", async () => {
  const fixture = await mountSettings({ compact: true });
  fixture.lock(true);
  await waitForClosed();
  await expect.element(columnsButton).toBeDisabled();
  fixture.lock(false);
  await expect.element(columnsButton).toBeEnabled();
});
